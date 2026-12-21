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

/** Test override for [TRUSTED_PROXIES_ENV]. Same presence rule as [WEBHOOK_PROPERTY]. */
internal const val TRUSTED_PROXIES_PROPERTY = "axcira.feedback.trustedProxies"

internal const val TRUSTED_PROXIES_ENV = "FEEDBACK_TRUSTED_PROXIES"

private const val CLIENT_KEY_MAX = 128
private const val MAX_TCP_PORT = 65535

internal fun configuredWebhookUrl(): String? = resolveWebhookUrl(System.getProperty(WEBHOOK_PROPERTY), System.getenv(WEBHOOK_ENV))

internal fun configuredRateLimitPerMinute(): Int = resolveRateLimitPerMinute(System.getProperty(RATE_PROPERTY), System.getenv(RATE_ENV))

internal fun configuredTrustedProxies(): Set<String> =
    resolveTrustedProxies(System.getProperty(TRUSTED_PROXIES_PROPERTY), System.getenv(TRUSTED_PROXIES_ENV))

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
    // -1 means the URL omitted the port. An explicit port outside 1..MAX_TCP_PORT is disabled.
    if (uri.port != -1 && uri.port !in 1..MAX_TCP_PORT) return null
    return trimmed
}

/** Comma-separated peer addresses. A set property wins, including when it is blank. */
internal fun resolveTrustedProxies(
    property: String?,
    env: String?,
): Set<String> {
    val raw = if (property != null) property else env
    return raw
        .orEmpty()
        .split(',')
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .toSet()
}

/**
 * Rate-limit bucket. The first [forwardedFor] hop is used only when [remoteHost]
 * is one of [trustedPeers]. Otherwise the socket address is used, so a client
 * cannot pick a fresh bucket by sending its own X-Forwarded-For.
 */
internal fun clientAddress(
    remoteHost: String,
    forwardedFor: String?,
    trustedPeers: Set<String>,
): String {
    val peer = remoteHost.trim()
    val forwarded =
        if (peer.isNotEmpty() && peer in trustedPeers) {
            forwardedFor
                ?.split(',')
                ?.firstOrNull()
                ?.trim()
                .orEmpty()
        } else {
            ""
        }
    val address = forwarded.ifEmpty { peer }
    return address.take(CLIENT_KEY_MAX).ifEmpty { "unknown" }
}
