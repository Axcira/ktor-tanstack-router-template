package net.axcira.features.feedback

import kotlinx.serialization.Serializable

/** Shown by `GET /api/v1/feedback/status`. Never includes the webhook URL. */
@Serializable
data class FeedbackStatusResponse(
    val enabled: Boolean,
)

@Serializable
data class FeedbackViewport(
    val width: Int,
    val height: Int,
)

@Serializable
data class FeedbackScroll(
    val x: Int,
    val y: Int,
)

/** JSON part (`metadata`) of `POST /api/v1/feedback`. */
@Serializable
data class FeedbackMetadata(
    val text: String,
    val pageUrl: String,
    val viewport: FeedbackViewport,
    val scroll: FeedbackScroll,
    val userAgent: String,
)

@Serializable
data class FeedbackErrorResponse(
    val message: String,
)

/** A file part named `images`, or a marker that the part exceeded the size cap while reading. */
sealed interface IncomingImage {
    data class File(
        val bytes: ByteArray,
        val contentType: String?,
    ) : IncomingImage

    data object TooLarge : IncomingImage
}

internal data class NormalizedImage(
    val bytes: ByteArray,
    val contentType: String,
    val filename: String,
)

sealed interface FeedbackSubmitResult {
    data object Accepted : FeedbackSubmitResult

    data object Disabled : FeedbackSubmitResult

    data object RateLimited : FeedbackSubmitResult

    data class Invalid(
        val reasons: List<String>,
    ) : FeedbackSubmitResult

    data object UpstreamFailed : FeedbackSubmitResult
}

internal object FeedbackLimits {
    const val TEXT = 4_000
    const val PAGE_URL = 2_000
    const val USER_AGENT = 1_000
    const val IMAGES = 4
    const val IMAGE_BYTES = 2 * 1024 * 1024
    const val TOTAL_IMAGE_BYTES = 8 * 1024 * 1024
    const val METADATA_BYTES = 32 * 1024
    const val VIEWPORT_MAX = 20_000
    const val SCROLL_MIN = -10_000_000
    const val SCROLL_MAX = 100_000_000
    const val EMBED_DESCRIPTION = 3_500
    const val EMBED_FIELD = 1_024
    const val EMBED_TOTAL = 6_000
    const val DEFAULT_RATE_PER_MINUTE = 10
    const val MAX_RATE_PER_MINUTE = 1_000
}
