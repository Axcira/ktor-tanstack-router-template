package net.axcira.features.feedback

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.forms.MultiPartFormDataContent
import io.ktor.client.request.forms.formData
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Instant
import kotlin.time.Duration.Companion.seconds

internal val discordJson =
    Json {
        encodeDefaults = true
        explicitNulls = false
    }

@Serializable
internal data class DiscordAllowedMentions(
    val parse: List<String> = emptyList(),
    val users: List<String> = emptyList(),
    val roles: List<String> = emptyList(),
)

@Serializable
internal data class DiscordField(
    val name: String,
    val value: String,
    val inline: Boolean = false,
)

@Serializable
internal data class DiscordEmbed(
    val title: String,
    val description: String,
    val fields: List<DiscordField>,
    val timestamp: String,
)

@Serializable
internal data class DiscordWebhookPayload(
    @SerialName("allowed_mentions")
    val allowedMentions: DiscordAllowedMentions = DiscordAllowedMentions(),
    val embeds: List<DiscordEmbed>,
)

internal fun createFeedbackHttpClient(): HttpClient =
    HttpClient(CIO) {
        expectSuccess = false
        install(HttpTimeout) {
            connectTimeoutMillis = DISCORD_CONNECT_TIMEOUT.inWholeMilliseconds
            requestTimeoutMillis = DISCORD_REQUEST_TIMEOUT.inWholeMilliseconds
            socketTimeoutMillis = DISCORD_REQUEST_TIMEOUT.inWholeMilliseconds
        }
    }

internal fun buildDiscordPayload(
    metadata: FeedbackMetadata,
    sentAt: Instant,
): DiscordWebhookPayload {
    val title = "気になる点"
    val fields =
        listOf(
            DiscordField("ページ", truncate(metadata.pageUrl.trim(), FeedbackLimits.EMBED_FIELD)),
            DiscordField(
                "ビューポート",
                "${metadata.viewport.width}×${metadata.viewport.height}",
                inline = true,
            ),
            DiscordField(
                "スクロール",
                "X: ${metadata.scroll.x} / Y: ${metadata.scroll.y}",
                inline = true,
            ),
            DiscordField(
                "User-Agent",
                truncate(metadata.userAgent.trim().ifEmpty { "-" }, FeedbackLimits.EMBED_FIELD),
            ),
        )
    val description =
        fitDescription(
            title,
            truncate(metadata.text.trim(), FeedbackLimits.EMBED_DESCRIPTION),
            fields,
        )
    return DiscordWebhookPayload(
        embeds =
            listOf(
                DiscordEmbed(
                    title = title,
                    description = description,
                    fields = fields,
                    timestamp = sentAt.toString(),
                ),
            ),
    )
}

internal suspend fun postDiscordWebhook(
    client: HttpClient,
    webhookUrl: String,
    payload: DiscordWebhookPayload,
    images: List<NormalizedImage>,
): Int {
    val payloadJson = discordJson.encodeToString(payload)
    val response =
        client.post(webhookUrl) {
            headers.append(HttpHeaders.UserAgent, "AxciraFeedback/1.0")
            setBody(
                MultiPartFormDataContent(
                    formData {
                        append(
                            "payload_json",
                            payloadJson,
                            Headers.build {
                                append(HttpHeaders.ContentType, "application/json")
                                append(
                                    HttpHeaders.ContentDisposition,
                                    "form-data; name=\"payload_json\"",
                                )
                            },
                        )
                        images.forEachIndexed { index, image ->
                            append(
                                "files[$index]",
                                image.bytes,
                                Headers.build {
                                    append(HttpHeaders.ContentType, image.contentType)
                                    append(
                                        HttpHeaders.ContentDisposition,
                                        "form-data; name=\"files[$index]\"; filename=\"${image.filename}\"",
                                    )
                                },
                            )
                        }
                    },
                ),
            )
        }
    // Drain the body so the connection can be reused. Never log it: Discord
    // error text is not useful to operators and must not be echoed to clients.
    response.bodyAsText()
    return response.status.value
}

internal fun imageFilename(
    index: Int,
    contentType: String,
): String {
    val ext =
        when (contentType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> "jpg"
        }
    return "feedback-${index + 1}.$ext"
}

internal fun truncate(
    value: String,
    max: Int,
): String {
    if (value.length <= max) return value
    if (max <= 1) return value.take(max)
    return value.take(max - 1) + "…"
}

private fun fitDescription(
    title: String,
    description: String,
    fields: List<DiscordField>,
): String {
    fun total(desc: String): Int = title.length + desc.length + fields.sumOf { it.name.length + it.value.length }

    val overflow = total(description) - FeedbackLimits.EMBED_TOTAL
    if (overflow <= 0) return description.ifEmpty { "-" }
    val budget = (description.length - overflow).coerceAtLeast(1)
    return truncate(description, budget).ifEmpty { "-" }
}

internal fun imageKind(
    bytes: ByteArray,
    declared: String?,
): String? {
    val sniffed = sniffImage(bytes) ?: return null
    val normalized = normalizeImageType(declared) ?: return sniffed
    if (normalized != sniffed) return null
    return sniffed
}

private fun sniffImage(bytes: ByteArray): String? =
    when {
        isJpeg(bytes) -> "image/jpeg"
        isPng(bytes) -> "image/png"
        isWebp(bytes) -> "image/webp"
        else -> null
    }

private fun isJpeg(bytes: ByteArray): Boolean =
    bytes.size >= JPEG_SIGNATURE.size &&
        bytes.copyOfRange(0, JPEG_SIGNATURE.size).contentEquals(JPEG_SIGNATURE)

private fun isPng(bytes: ByteArray): Boolean =
    bytes.size >= PNG_MIN_HEADER_SIZE &&
        bytes.copyOfRange(0, PNG_SIGNATURE.size).contentEquals(PNG_SIGNATURE)

private fun isWebp(bytes: ByteArray): Boolean =
    bytes.size >= WEBP_HEADER_SIZE &&
        bytes.copyOfRange(0, RIFF_TAG_SIZE).contentEquals(RIFF) &&
        bytes.copyOfRange(WEBP_TAG_OFFSET, WEBP_HEADER_SIZE).contentEquals(WEBP)

/** Null means the part omitted a content type. A non-image type returns a sentinel that fails the match. */
private fun normalizeImageType(raw: String?): String? {
    if (raw.isNullOrBlank()) return null
    return when (raw.substringBefore(';').trim().lowercase()) {
        "image/jpg", "image/jpeg", "image/pjpeg" -> "image/jpeg"
        "image/png" -> "image/png"
        "image/webp" -> "image/webp"
        else -> REJECTED_TYPE
    }
}

private val DISCORD_CONNECT_TIMEOUT = 5.seconds
private val DISCORD_REQUEST_TIMEOUT = 20.seconds
private val JPEG_SIGNATURE = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
private const val PNG_MIN_HEADER_SIZE = 8
private val PNG_SIGNATURE =
    byteArrayOf(0x89.toByte(), 0x50.toByte(), 0x4E.toByte(), 0x47.toByte())
private const val WEBP_HEADER_SIZE = 12
private const val RIFF_TAG_SIZE = 4
private const val WEBP_TAG_OFFSET = 8
private val RIFF = "RIFF".toByteArray(Charsets.US_ASCII)
private val WEBP = "WEBP".toByteArray(Charsets.US_ASCII)
private const val REJECTED_TYPE = "rejected"
