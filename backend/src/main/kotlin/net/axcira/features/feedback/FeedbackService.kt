package net.axcira.features.feedback

import io.ktor.client.HttpClient
import io.ktor.http.HttpStatusCode
import io.ktor.http.isSuccess
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Instant

class FeedbackService {
    private val log = LoggerFactory.getLogger(FeedbackService::class.java)
    private val rateLimiter = FeedbackRateLimiter(limit = ::configuredRateLimitPerMinute)
    private val http: HttpClient by lazy { createFeedbackHttpClient() }
    private val metadataJson =
        Json {
            ignoreUnknownKeys = false
            isLenient = false
        }

    /** Whether the FAB should render. The webhook URL is not part of the result. */
    fun status(): FeedbackStatusResponse = FeedbackStatusResponse(enabled = configuredWebhookUrl() != null)

    /**
     * Consume one attempt before the body is read.
     * Returns [FeedbackSubmitResult.Disabled] without consuming an attempt,
     * [FeedbackSubmitResult.RateLimited] when the bucket is full, or null when the caller may read the body.
     */
    fun reserve(clientKey: String): FeedbackSubmitResult? {
        if (configuredWebhookUrl() == null) return FeedbackSubmitResult.Disabled
        if (!rateLimiter.tryAcquire(clientKey)) return FeedbackSubmitResult.RateLimited
        return null
    }

    /**
     * Validate and forward one submission.
     * [reserve] has already consumed the attempt, including when this submission is invalid.
     */
    suspend fun submit(
        metadataJsonText: String?,
        images: List<IncomingImage>,
    ): FeedbackSubmitResult {
        val webhook = configuredWebhookUrl() ?: return FeedbackSubmitResult.Disabled

        val metadata =
            when (val parsed = parseMetadata(metadataJsonText, images.size)) {
                is Parse.Ok -> parsed.value
                is Parse.Bad -> return FeedbackSubmitResult.Invalid(parsed.reasons)
            }
        val normalized =
            when (val parsed = normalizeImages(images)) {
                is Parse.Ok -> parsed.value
                is Parse.Bad -> return FeedbackSubmitResult.Invalid(parsed.reasons)
            }
        val payload = buildDiscordPayload(metadata, Instant.now())

        val statusCode = postDiscordOrNull(webhook, payload, normalized) ?: return FeedbackSubmitResult.UpstreamFailed
        if (!HttpStatusCode.fromValue(statusCode).isSuccess()) {
            log.warn("Feedback delivery failed with HTTP {}", statusCode)
            return FeedbackSubmitResult.UpstreamFailed
        }
        return FeedbackSubmitResult.Accepted
    }

    @Suppress("TooGenericExceptionCaught") // Discord HTTP failures vary; any non-cancel error is upstream failure.
    private suspend fun postDiscordOrNull(
        webhook: String,
        payload: DiscordWebhookPayload,
        images: List<NormalizedImage>,
    ): Int? =
        try {
            postDiscordWebhook(http, webhook, payload, images)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Exception messages from the HTTP client include the request URL.
            log.warn("Feedback delivery failed ({})", e.javaClass.simpleName)
            null
        }

    private fun parseMetadata(
        metadataJsonText: String?,
        imageCount: Int,
    ): Parse<FeedbackMetadata> {
        val reasons = mutableListOf<String>()
        if (imageCount > FeedbackLimits.IMAGES) {
            reasons += "画像は4枚までです"
        }
        if (metadataJsonText.isNullOrBlank()) {
            reasons += "メモの情報がありません"
            return Parse.Bad(reasons)
        }

        val metadata =
            try {
                metadataJson.decodeFromString<FeedbackMetadata>(metadataJsonText)
            } catch (_: Exception) {
                reasons += "メモの情報を読み取れませんでした"
                return Parse.Bad(reasons)
            }

        val text = metadata.text.trim()
        if (text.isEmpty()) {
            reasons += "メモを入力してください"
        } else if (text.length > FeedbackLimits.TEXT) {
            reasons += "メモは${FeedbackLimits.TEXT}文字以内にしてください"
        }

        val pageUrl = metadata.pageUrl.trim()
        if (pageUrl.isEmpty()) {
            reasons += "ページ URL がありません"
        } else if (pageUrl.length > FeedbackLimits.PAGE_URL) {
            reasons += "ページ URL は${FeedbackLimits.PAGE_URL}文字以内にしてください"
        }

        if (metadata.userAgent.length > FeedbackLimits.USER_AGENT) {
            reasons += "User-Agent は${FeedbackLimits.USER_AGENT}文字以内にしてください"
        }

        if (metadata.viewport.width !in 0..FeedbackLimits.VIEWPORT_MAX ||
            metadata.viewport.height !in 0..FeedbackLimits.VIEWPORT_MAX
        ) {
            reasons += "画面サイズが不正です"
        }
        if (metadata.scroll.x !in FeedbackLimits.SCROLL_MIN..FeedbackLimits.SCROLL_MAX ||
            metadata.scroll.y !in FeedbackLimits.SCROLL_MIN..FeedbackLimits.SCROLL_MAX
        ) {
            reasons += "スクロール位置が不正です"
        }

        if (reasons.isNotEmpty()) return Parse.Bad(reasons.distinct())
        return Parse.Ok(metadata.copy(text = text, pageUrl = pageUrl, userAgent = metadata.userAgent.trim()))
    }

    private fun normalizeImages(images: List<IncomingImage>): Parse<List<NormalizedImage>> {
        if (images.size > FeedbackLimits.IMAGES) {
            return Parse.Bad(listOf("画像は4枚までです"))
        }
        val reasons = mutableListOf<String>()
        val normalized = mutableListOf<NormalizedImage>()
        var tooLarge = false
        var badType = false
        for (image in images) {
            when (image) {
                IncomingImage.TooLarge -> {
                    tooLarge = true
                }

                is IncomingImage.File -> {
                    if (image.bytes.size > FeedbackLimits.IMAGE_BYTES) {
                        tooLarge = true
                        continue
                    }
                    val kind = imageKind(image.bytes, image.contentType)
                    if (kind == null) {
                        badType = true
                        continue
                    }
                    normalized +=
                        NormalizedImage(
                            bytes = image.bytes,
                            contentType = kind,
                            filename = imageFilename(normalized.size, kind),
                        )
                }
            }
        }
        if (tooLarge) reasons += "画像は1枚あたり2MBまでです"
        if (badType) reasons += "画像は WebP、JPEG、PNG のみ添付できます"
        if (normalized.sumOf { it.bytes.size } > FeedbackLimits.TOTAL_IMAGE_BYTES) {
            reasons += "画像の合計は8MBまでです"
        }
        if (reasons.isNotEmpty()) return Parse.Bad(reasons)
        return Parse.Ok(normalized)
    }

    private sealed interface Parse<out T> {
        data class Ok<T>(
            val value: T,
        ) : Parse<T>

        data class Bad(
            val reasons: List<String>,
        ) : Parse<Nothing>
    }
}
