package net.axcira.features.feedback

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class FeedbackPayloadTest {
    private val json = Json { ignoreUnknownKeys = false }

    @Test
    fun `webhook url blank or non-http is disabled and a set property wins`() {
        assertNull(resolveWebhookUrl(property = null, env = null))
        assertNull(resolveWebhookUrl(property = null, env = "  "))
        assertNull(resolveWebhookUrl(property = "", env = "https://discord.com/api/webhooks/a/b"))
        assertNull(resolveWebhookUrl(property = "javascript:alert(1)", env = null))
        assertNull(resolveWebhookUrl(property = "file:///tmp/hook", env = null))
        assertEquals(
            "https://discord.com/api/webhooks/a/b",
            resolveWebhookUrl(property = null, env = " https://discord.com/api/webhooks/a/b "),
        )
        assertEquals(
            "http://127.0.0.1:9/hook",
            resolveWebhookUrl(property = "http://127.0.0.1:9/hook", env = "https://discord.com/api/webhooks/a/b"),
        )
        assertNull(resolveWebhookUrl(property = "https://discord.com:99999/api/webhooks/a/b", env = null))
        assertNull(resolveWebhookUrl(property = "https://discord.com:0/api/webhooks/a/b", env = null))
    }

    @Test
    fun `forwarded address counts only for a trusted peer`() {
        val trusted = setOf("10.0.0.8")
        assertEquals(
            "203.0.113.10",
            clientAddress("10.0.0.8", "203.0.113.10, 10.0.0.1", trusted),
        )
        assertEquals(
            "10.0.0.8",
            clientAddress("10.0.0.8", "203.0.113.10", emptySet()),
        )
        assertEquals(
            "203.0.113.10",
            clientAddress("10.0.0.8", "203.0.113.10", resolveTrustedProxies("10.0.0.8, 10.0.0.9", "203.0.113.1")),
        )
        assertEquals(emptySet(), resolveTrustedProxies("", "10.0.0.8"))
        assertEquals("unknown", clientAddress("  ", null, emptySet()))
    }

    @Test
    fun `rate limit falls back unless it is a positive bounded integer`() {
        assertEquals(FeedbackLimits.DEFAULT_RATE_PER_MINUTE, resolveRateLimitPerMinute(null, null))
        assertEquals(FeedbackLimits.DEFAULT_RATE_PER_MINUTE, resolveRateLimitPerMinute("", "nope"))
        assertEquals(FeedbackLimits.DEFAULT_RATE_PER_MINUTE, resolveRateLimitPerMinute("0", null))
        assertEquals(FeedbackLimits.DEFAULT_RATE_PER_MINUTE, resolveRateLimitPerMinute("-3", null))
        assertEquals(FeedbackLimits.DEFAULT_RATE_PER_MINUTE, resolveRateLimitPerMinute("1001", null))
        assertEquals(2, resolveRateLimitPerMinute("2", "10"))
        assertEquals(10, resolveRateLimitPerMinute(null, "10"))
    }

    @Test
    fun `payload disables mentions and stays inside discord embed limits`() {
        val text = "@everyone @here <@123> <@&456> " + "あ".repeat(3900)
        val payload =
            buildDiscordPayload(
                FeedbackMetadata(
                    text = text,
                    pageUrl = "https://example.test/" + "u".repeat(1_900),
                    viewport = FeedbackViewport(1440, 900),
                    scroll = FeedbackScroll(3, 240),
                    userAgent = "Mozilla/" + "a".repeat(900),
                ),
                Instant.parse("2026-12-08T01:08:00Z"),
            )
        val root = json.parseToJsonElement(discordJson.encodeToString(payload)).jsonObject
        val mentions = root.getValue("allowed_mentions").jsonObject
        assertEquals(0, mentions.getValue("parse").jsonArray.size)
        assertEquals(0, mentions.getValue("users").jsonArray.size)
        assertEquals(0, mentions.getValue("roles").jsonArray.size)

        val embed =
            root
                .getValue("embeds")
                .jsonArray
                .first()
                .jsonObject
        val description = embed.getValue("description").jsonPrimitive.content
        assertTrue(description.contains("@everyone"))
        assertTrue(description.length <= 4096)
        assertEquals("2026-12-08T01:08:00Z", embed.getValue("timestamp").jsonPrimitive.content)

        val fields = embed.getValue("fields").jsonArray.map { it.jsonObject }
        assertEquals(listOf("ページ", "ビューポート", "スクロール", "User-Agent"), fields.map { it.getValue("name").jsonPrimitive.content })
        assertTrue(
            fields.all {
                it
                    .getValue("value")
                    .jsonPrimitive.content.length <= 1024
            },
        )
        assertTrue(
            fields[1]
                .getValue("value")
                .jsonPrimitive.content
                .contains("1440×900"),
        )
        assertTrue(
            fields[2]
                .getValue("value")
                .jsonPrimitive.content
                .contains("240"),
        )

        val total =
            embed
                .getValue("title")
                .jsonPrimitive.content.length +
                description.length +
                fields.sumOf {
                    it
                        .getValue("name")
                        .jsonPrimitive.content.length +
                        it
                            .getValue("value")
                            .jsonPrimitive.content.length
                }
        assertTrue(total <= FeedbackLimits.EMBED_TOTAL, "embed length $total")
    }

    @Test
    fun `blank user agent becomes a non-empty field`() {
        val payload =
            buildDiscordPayload(
                sampleMetadata(userAgent = "  "),
                Instant.parse("2026-12-08T00:00:00Z"),
            )
        val fields = payload.embeds.single().fields
        assertEquals("-", fields.last().value)
    }

    @Test
    fun `image kind matches magic bytes and declared type`() {
        assertEquals("image/jpeg", imageKind(JPEG, "image/jpeg"))
        assertEquals("image/jpeg", imageKind(JPEG, "image/jpg; charset=binary"))
        assertEquals("image/png", imageKind(PNG, "image/png"))
        assertEquals("image/webp", imageKind(WEBP, "image/webp"))
        assertEquals("image/png", imageKind(PNG, null))
        assertNull(imageKind(JPEG, "image/png"))
        assertNull(imageKind(JPEG, "text/plain"))
        assertNull(imageKind(byteArrayOf(1, 2, 3), "image/jpeg"))
    }

    @Test
    fun `png prefixes shorter than 8 bytes are rejected`() {
        for (size in 4..7) {
            val truncated = PNG.copyOf(size)
            assertNull(imageKind(truncated, "image/png"))
            assertNull(imageKind(truncated, null))
        }
    }

    @Test
    fun `rate limiter blocks inside the window and allows another address`() {
        var now = 1_000_000L
        val limiter = FeedbackRateLimiter(limit = { 2 }, windowMillis = 60_000, now = { now })
        assertTrue(limiter.tryAcquire("203.0.113.10"))
        assertTrue(limiter.tryAcquire("203.0.113.10"))
        assertFalse(limiter.tryAcquire("203.0.113.10"))
        assertTrue(limiter.tryAcquire("203.0.113.11"))
        now += 60_001
        assertTrue(limiter.tryAcquire("203.0.113.10"))
    }

    @Test
    fun `a full address table keeps existing limits and drops new addresses`() {
        var now = 1_000L
        val limiter = FeedbackRateLimiter(limit = { 1 }, windowMillis = 60_000, now = { now }, maxKeys = 2)
        assertTrue(limiter.tryAcquire("a"))
        assertTrue(limiter.tryAcquire("b"))
        assertFalse(limiter.tryAcquire("a"))
        assertFalse(limiter.tryAcquire("c"))
        now += 60_001
        assertTrue(limiter.tryAcquire("c"))
        assertTrue(limiter.tryAcquire("a"))
    }

    private fun sampleMetadata(userAgent: String) =
        FeedbackMetadata(
            text = "メモ",
            pageUrl = "https://example.test/articles/1",
            viewport = FeedbackViewport(1, 1),
            scroll = FeedbackScroll(0, 0),
            userAgent = userAgent,
        )

    private companion object {
        val JPEG = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xD9.toByte())
        val PNG =
            byteArrayOf(
                0x89.toByte(),
                0x50.toByte(),
                0x4E.toByte(),
                0x47.toByte(),
                0x0D.toByte(),
                0x0A.toByte(),
                0x1A.toByte(),
                0x0A.toByte(),
            )
        val WEBP = "RIFF".toByteArray() + byteArrayOf(0, 0, 0, 0) + "WEBP".toByteArray()
    }
}
