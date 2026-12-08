package net.axcira.features.feedback

import com.sun.net.httpserver.HttpServer
import io.ktor.client.request.forms.MultiPartFormDataContent
import io.ktor.client.request.forms.formData
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import net.axcira.assertStatus
import net.axcira.test
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.slf4j.LoggerFactory
import java.net.InetSocketAddress
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class FeedbackRoutingTest {
    private val json = Json { ignoreUnknownKeys = true }

    @BeforeEach
    fun isolateConfig() {
        System.setProperty(WEBHOOK_PROPERTY, "")
        System.clearProperty(RATE_PROPERTY)
        System.setProperty(TRUSTED_PROXIES_PROPERTY, "localhost,127.0.0.1,0:0:0:0:0:0:0:1")
    }

    @AfterAll
    fun clearConfig() {
        System.clearProperty(WEBHOOK_PROPERTY)
        System.clearProperty(RATE_PROPERTY)
        System.clearProperty(TRUSTED_PROXIES_PROPERTY)
    }

    @Test
    fun `status is disabled and post is not found when the webhook is unset`() =
        test { client ->
            val status = client.get("/api/v1/feedback/status").assertStatus(HttpStatusCode.OK)
            assertEquals("no-store", status.headers[HttpHeaders.CacheControl])
            assertFalse(status.bodyAsText().contains("http"))
            val body = json.parseToJsonElement(status.bodyAsText()).jsonObject
            assertEquals(
                false,
                body
                    .getValue("enabled")
                    .jsonPrimitive.content
                    .toBoolean(),
            )

            val denied =
                client
                    .post("/api/v1/feedback") {
                        header("X-Forwarded-For", "203.0.113.20")
                        setBody(note())
                    }.assertStatus(HttpStatusCode.NotFound)
                    .bodyAsText()
            assertTrue(denied.contains("利用できません"))
            assertFalse(denied.contains("FEEDBACK_DISCORD_WEBHOOK"))
        }

    @Test
    fun `non-http webhook stays disabled`() =
        test { client ->
            System.setProperty(WEBHOOK_PROPERTY, "javascript:alert(1)")
            val body =
                client
                    .get("/api/v1/feedback/status")
                    .assertStatus(HttpStatusCode.OK)
                    .bodyAsText()
            assertTrue(body.contains("\"enabled\":false") || body.contains("\"enabled\": false"))
        }

    @Test
    fun `blank text and too many or illegal images are rejected without calling discord`() =
        webhook { capture ->
            test { client ->
                val blank =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.21")
                            setBody(note(text = "   "))
                        }.assertStatus(HttpStatusCode.BadRequest)
                        .bodyAsText()
                assertTrue(blank.contains("メモを入力してください"))

                val badType =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.22")
                            setBody(note(images = listOf(ImagePart("text/plain", "note.txt", "hello".toByteArray()))))
                        }.assertStatus(HttpStatusCode.BadRequest)
                        .bodyAsText()
                assertTrue(badType.contains("WebP"))

                val tooMany =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.23")
                            setBody(note(images = List(5) { ImagePart("image/jpeg", "a.jpg", JPEG) }))
                        }.assertStatus(HttpStatusCode.BadRequest)
                        .bodyAsText()
                assertTrue(tooMany.contains("4枚"))

                val huge =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.24")
                            setBody(
                                note(
                                    images =
                                        listOf(
                                            ImagePart(
                                                "image/jpeg",
                                                "big.jpg",
                                                JPEG + ByteArray(FeedbackLimits.IMAGE_BYTES),
                                            ),
                                        ),
                                ),
                            )
                        }.assertStatus(HttpStatusCode.BadRequest)
                        .bodyAsText()
                assertTrue(huge.contains("2MB"))

                val padded =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.25")
                            setBody(note(extraSpaces = FeedbackLimits.METADATA_BYTES))
                        }.assertStatus(HttpStatusCode.BadRequest)
                        .bodyAsText()
                assertTrue(padded.contains("大きすぎます"))
                assertEquals(0, capture.requests.size)
            }
        }

    @Test
    fun `png is accepted and the discord body disables mentions`() =
        webhook { capture ->
            test { client ->
                client
                    .post("/api/v1/feedback") {
                        header("X-Forwarded-For", "203.0.113.30")
                        setBody(
                            note(
                                text = "@everyone タイトルが切れます",
                                pageUrl = "https://mock.example/articles/42/edit",
                                userAgent = "SalesMeeting/1.0",
                                images = listOf(ImagePart("image/png", "shot.png", PNG)),
                            ),
                        )
                    }.assertStatus(HttpStatusCode.NoContent)

                val request = capture.requests.single()
                assertTrue(request.contentType.startsWith("multipart/form-data"))
                assertTrue(request.path.contains(capture.token))
                val parts = multipartParts(request.contentType, request.body)
                val payload = parts.getValue("payload_json").toString(Charsets.UTF_8)
                assertFalse(payload.contains(capture.token))
                val root = json.parseToJsonElement(payload).jsonObject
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
                assertTrue(
                    embed
                        .getValue("description")
                        .jsonPrimitive.content
                        .contains("タイトルが切れます"),
                )
                assertTrue(
                    embed
                        .getValue("description")
                        .jsonPrimitive.content
                        .contains("@everyone"),
                )
                val fields = embed.getValue("fields").jsonArray.map { it.jsonObject }
                assertTrue(
                    fields.any {
                        it
                            .getValue("value")
                            .jsonPrimitive.content
                            .contains("/articles/42/edit")
                    },
                )
                assertTrue(
                    fields.any {
                        it
                            .getValue("value")
                            .jsonPrimitive.content
                            .contains("1440×900")
                    },
                )
                assertTrue(
                    fields.any {
                        it
                            .getValue("value")
                            .jsonPrimitive.content
                            .contains("240")
                    },
                )
                assertTrue(
                    fields.any {
                        it
                            .getValue("value")
                            .jsonPrimitive.content
                            .contains("SalesMeeting/1.0")
                    },
                )
                assertTrue(
                    embed
                        .getValue("timestamp")
                        .jsonPrimitive.content
                        .isNotBlank(),
                )
                val file = parts.getValue("files[0]")
                assertEquals(0x89.toByte(), file[0])
                assertEquals('P'.code.toByte(), file[1])
            }
        }

    @Test
    fun `discord failures become a server error and do not leak the webhook`() =
        webhook { capture ->
            test { client ->
                capture.status = 429
                val limited =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.40")
                            setBody(note())
                        }.assertStatus(HttpStatusCode.BadGateway)
                        .bodyAsText()
                assertFalse(limited.contains(capture.token))
                assertFalse(limited.contains("127.0.0.1"))

                capture.status = 500
                val failed =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.41")
                            setBody(note())
                        }.assertStatus(HttpStatusCode.BadGateway)
                        .bodyAsText()
                assertFalse(failed.contains(capture.token))
                assertTrue(capture.requests.size >= 2)
            }
        }

    @Test
    fun `the same address is rate limited`() =
        webhook { capture ->
            System.setProperty(RATE_PROPERTY, "2")
            test { client ->
                repeat(2) {
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.50, 10.0.0.8")
                            setBody(note(text = "回数 $it"))
                        }.assertStatus(HttpStatusCode.NoContent)
                }
                val blocked =
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.50")
                            setBody(note())
                        }.assertStatus(HttpStatusCode.TooManyRequests)
                        .bodyAsText()
                assertTrue(blocked.contains("上限"))
                assertFalse(blocked.contains(capture.token))
                assertEquals(2, capture.requests.size)

                client
                    .post("/api/v1/feedback") {
                        header("X-Forwarded-For", "203.0.113.51")
                        setBody(note(text = "別の人"))
                    }.assertStatus(HttpStatusCode.NoContent)
            }
        }

    @Test
    fun `delivery failure logs do not contain the webhook`() =
        webhook { capture ->
            val logger = LoggerFactory.getLogger(FeedbackService::class.java) as ch.qos.logback.classic.Logger
            val appender =
                ch.qos.logback.core.read
                    .ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>()
            appender.start()
            logger.addAppender(appender)
            try {
                test { client ->
                    capture.status = 502
                    client
                        .post("/api/v1/feedback") {
                            header("X-Forwarded-For", "203.0.113.60")
                            setBody(note())
                        }.assertStatus(HttpStatusCode.BadGateway)
                }
                assertTrue(appender.list.isNotEmpty())
                assertTrue(
                    appender.list.none { event ->
                        event.formattedMessage.contains(capture.token) || event.throwableProxy != null
                    },
                )
            } finally {
                logger.detachAppender(appender)
            }
        }

    private fun note(
        text: String = "気になる点があります",
        pageUrl: String = "https://mock.example/articles/42/edit?authuser=0",
        userAgent: String = "TestAgent",
        images: List<ImagePart> = emptyList(),
        extraSpaces: Int = 0,
    ): MultiPartFormDataContent =
        MultiPartFormDataContent(
            formData {
                val metadata =
                    buildString {
                        append("{\"text\":${json.encodeToString(text)},")
                        append("\"pageUrl\":${json.encodeToString(pageUrl)},")
                        append("\"viewport\":{\"width\":1440,\"height\":900},")
                        append("\"scroll\":{\"x\":0,\"y\":240},")
                        append("\"userAgent\":${json.encodeToString(userAgent)}}")
                        repeat(extraSpaces) { append(' ') }
                    }
                append(
                    "metadata",
                    metadata,
                    Headers.build {
                        append(HttpHeaders.ContentType, "application/json")
                    },
                )
                images.forEach { image ->
                    append(
                        "images",
                        image.bytes,
                        Headers.build {
                            append(HttpHeaders.ContentType, image.contentType)
                            append(
                                HttpHeaders.ContentDisposition,
                                "form-data; name=\"images\"; filename=\"${image.filename}\"",
                            )
                        },
                    )
                }
            },
        )

    private data class ImagePart(
        val contentType: String,
        val filename: String,
        val bytes: ByteArray,
    )

    private class Capture(
        val token: String,
        val server: HttpServer,
    ) : AutoCloseable {
        val requests = mutableListOf<Recorded>()
        var status: Int = 200

        val url: String
            get() = "http://127.0.0.1:${server.address.port}/webhook/$token"

        override fun close() {
            server.stop(0)
        }
    }

    private data class Recorded(
        val path: String,
        val contentType: String,
        val body: ByteArray,
    )

    private fun webhook(block: (Capture) -> Unit) {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val capture = Capture(token = "super-secret-token", server = server)
        server.createContext("/") { exchange ->
            val body = exchange.requestBody.readBytes()
            capture.requests +=
                Recorded(
                    path = exchange.requestURI.path,
                    contentType = exchange.requestHeaders.getFirst("Content-Type") ?: "",
                    body = body,
                )
            val response = "{}".toByteArray()
            exchange.sendResponseHeaders(capture.status, response.size.toLong())
            exchange.responseBody.use { it.write(response) }
        }
        server.start()
        System.setProperty(WEBHOOK_PROPERTY, capture.url)
        try {
            block(capture)
        } finally {
            System.setProperty(WEBHOOK_PROPERTY, "")
            capture.close()
        }
    }

    private fun multipartParts(
        contentType: String,
        body: ByteArray,
    ): Map<String, ByteArray> {
        val boundary =
            contentType
                .substringAfter("boundary=")
                .trim()
                .removePrefix("\"")
                .substringBefore("\"")
        val delimiter = "--$boundary".toByteArray(Charsets.US_ASCII)
        val pieces = split(body, delimiter)
        val parts = linkedMapOf<String, ByteArray>()
        for (piece in pieces) {
            val headerEnd = indexOf(piece, HEADER_BREAK, 0)
            if (headerEnd < 0) continue
            val headers = piece.copyOfRange(0, headerEnd).toString(Charsets.ISO_8859_1)
            val name = NAME.find(headers)?.groupValues?.get(1) ?: continue
            var content = piece.copyOfRange(headerEnd + HEADER_BREAK.size, piece.size)
            if (content.size >= 2 &&
                content[content.size - 2] == '\r'.code.toByte() &&
                content[content.size - 1] == '\n'.code.toByte()
            ) {
                content = content.copyOfRange(0, content.size - 2)
            }
            parts[name] = content
        }
        return parts
    }

    private fun split(
        body: ByteArray,
        delimiter: ByteArray,
    ): List<ByteArray> {
        val parts = mutableListOf<ByteArray>()
        var start = 0
        while (true) {
            val idx = indexOf(body, delimiter, start)
            if (idx < 0) break
            if (idx > start) parts += body.copyOfRange(start, idx)
            start = idx + delimiter.size
        }
        return parts
    }

    private fun indexOf(
        haystack: ByteArray,
        needle: ByteArray,
        from: Int,
    ): Int {
        if (needle.isEmpty() || from > haystack.size - needle.size) return -1
        for (i in from..haystack.size - needle.size) {
            var matched = true
            for (j in needle.indices) {
                if (haystack[i + j] != needle[j]) {
                    matched = false
                    break
                }
            }
            if (matched) return i
        }
        return -1
    }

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
        val HEADER_BREAK = "\r\n\r\n".toByteArray(Charsets.US_ASCII)
        val NAME = Regex("""name="([^"]+)"""")
    }
}
