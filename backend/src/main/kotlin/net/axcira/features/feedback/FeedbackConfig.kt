package net.axcira.features.feedback

import java.net.URI

/**
 * Test override. When the property is present — even blank — it replaces
 * [WEBHOOK_ENV] so tests never fall through to a real webhook.
 */
internal const val WEBHOOK_PROPERTY = "axcira.feedback.webhook"

/** Test override for [RATE_ENV]. Same presence rule as [WEBHOOK_PROPERTY]. */
internal const val RATE_PROPERTY = "axcira.feedback.rateLimitPerMinute"

internal const val WEBHOOK_ENV = "FEEDBACK_DISCORD_WEBHOOK"
internal const val RATE_ENV = "FEEDBACK_RATE_LIMIT_PER_MINUTE"

internal fun configuredWebhookUrl(): String? = resolveWebhookUrl(System.getProperty(WEBHOOK_PROPERTY), System.getenv(WEBHOOK_ENV))

internal fun configuredRateLimitPerMinute(): Int = resolveRateLimitPerMinute(System.getProperty(RATE_PROPERTY), System.getenv(RATE_ENV))

/**
 * Blank, missing, and non-http(s) values are disabled.
 * A set [property] wins over [env], including when the property is blank.
 */
internal fun resolveWebhookUrl(
    property: String?,
    env: String?,
): String? {
    val raw = if (property != null) property else env
    return normalizeWebhook(raw)
}

internal fun resolveRateLimitPerMinute(
    property: String?,
    env: String?,
): Int {
    val raw = if (property != null) property else env
    val parsed = raw?.trim()?.toIntOrNull() ?: return FeedbackLimits.DEFAULT_RATE_PER_MINUTE
    if (parsed !in 1..FeedbackLimits.MAX_RATE_PER_MINUTE) return FeedbackLimits.DEFAULT_RATE_PER_MINUTE
    return parsed
}

internal fun normalizeWebhook(raw: String?): String? {
    val trimmed = raw?.trim().orEmpty()
    if (trimmed.isEmpty()) return null
    val uri = runCatching { URI(trimmed) }.getOrNull() ?: return null
    val scheme = uri.scheme?.lowercase()
    if (scheme != "http" && scheme != "https") return null
    if (uri.host.isNullOrBlank()) return null
    return trimmed
}
