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
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Instant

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
    val allowed_mentions: DiscordAllowedMentions = DiscordAllowedMentions(),
    val embeds: List<DiscordEmbed>,
)

internal fun createFeedbackHttpClient(): HttpClient =
    HttpClient(CIO) {
        expectSuccess = false
        install(HttpTimeout) {
            connectTimeoutMillis = 5_000
            requestTimeoutMillis = 20_000
            socketTimeoutMillis = 20_000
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

private fun sniffImage(bytes: ByteArray): String? {
    if (bytes.size >= 3 &&
        bytes[0] == 0xFF.toByte() &&
        bytes[1] == 0xD8.toByte() &&
        bytes[2] == 0xFF.toByte()
    ) {
        return "image/jpeg"
    }
    if (bytes.size >= 8 &&
        bytes[0] == 0x89.toByte() &&
        bytes[1] == 0x50.toByte() &&
        bytes[2] == 0x4E.toByte() &&
        bytes[3] == 0x47.toByte()
    ) {
        return "image/png"
    }
    if (bytes.size >= 12 &&
        bytes.copyOfRange(0, 4).contentEquals(RIFF) &&
        bytes.copyOfRange(8, 12).contentEquals(WEBP)
    ) {
        return "image/webp"
    }
    return null
}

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

private val RIFF = "RIFF".toByteArray(Charsets.US_ASCII)
private val WEBP = "WEBP".toByteArray(Charsets.US_ASCII)
private const val REJECTED_TYPE = "rejected"
