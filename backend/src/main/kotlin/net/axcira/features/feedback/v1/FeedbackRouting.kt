package net.axcira.features.feedback.v1

import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.PartData
import io.ktor.http.content.forEachPart
import io.ktor.openapi.JsonSchema
import io.ktor.openapi.JsonType
import io.ktor.openapi.ReferenceOr
import io.ktor.openapi.jsonSchema
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCall
import io.ktor.server.plugins.di.dependencies
import io.ktor.server.request.receiveMultipart
import io.ktor.server.response.respond
import io.ktor.server.routing.get
import io.ktor.server.routing.openapi.describe
import io.ktor.server.routing.post
import io.ktor.utils.io.ExperimentalKtorApi
import io.ktor.utils.io.readBuffer
import kotlinx.coroutines.CancellationException
import kotlinx.io.readByteArray
import net.axcira.apiRouting
import net.axcira.features.feedback.FeedbackErrorResponse
import net.axcira.features.feedback.FeedbackLimits
import net.axcira.features.feedback.FeedbackMetadata
import net.axcira.features.feedback.FeedbackService
import net.axcira.features.feedback.FeedbackSubmitResult
import net.axcira.features.feedback.IncomingImage
import net.axcira.features.feedback.clientAddress
import net.axcira.features.feedback.configuredTrustedProxies
import net.axcira.plugins.ValidationErrorBody

@OptIn(ExperimentalKtorApi::class)
fun Application.feedback() {
    val feedbackService: FeedbackService by dependencies

    apiRouting("/feedback") {
        /**
         * Whether feedback submission is enabled.
         *
         * Does not reveal the webhook URL.
         *
         * OperationID: feedbackStatusV1
         */
        get("/status") {
            call.response.headers.append(HttpHeaders.CacheControl, "no-store")
            call.respond(feedbackService.status())
        }

        /**
         * Forward one feedback note to the configured Discord webhook.
         *
         * OperationID: submitFeedbackV1
         *
         * Response: 204
         * Response: 400 application/json [ValidationErrorBody] Validation failed
         * Response: 404 application/json [FeedbackErrorResponse] Feedback is not configured
         * Response: 429 application/json [FeedbackErrorResponse] Too many submissions from this address
         * Response: 502 application/json [FeedbackErrorResponse] The webhook did not accept the submission
         */
        post {
            val reserved = feedbackService.reserve(clientKey(call))
            val submission = if (reserved == null) readSubmission(call) else null
            val result =
                when {
                    reserved != null -> {
                        reserved
                    }

                    submission == null -> {
                        FeedbackSubmitResult.Invalid(listOf("メモの情報がありません"))
                    }

                    submission.metadataTooLarge -> {
                        FeedbackSubmitResult.Invalid(listOf("メモの情報が大きすぎます"))
                    }

                    else -> {
                        feedbackService.submit(
                            metadataJsonText = submission.metadata,
                            images = submission.images,
                        )
                    }
                }
            when (result) {
                FeedbackSubmitResult.Accepted -> {
                    call.respond(HttpStatusCode.NoContent)
                }

                FeedbackSubmitResult.Disabled -> {
                    call.respond(
                        HttpStatusCode.NotFound,
                        FeedbackErrorResponse("フィードバックは利用できません。"),
                    )
                }

                FeedbackSubmitResult.RateLimited -> {
                    call.respond(
                        HttpStatusCode.TooManyRequests,
                        FeedbackErrorResponse("送信回数の上限に達しました。しばらくしてからもう一度お試しください。"),
                    )
                }

                is FeedbackSubmitResult.Invalid -> {
                    call.respond(HttpStatusCode.BadRequest, ValidationErrorBody(reasons = result.reasons))
                }

                FeedbackSubmitResult.UpstreamFailed -> {
                    call.respond(
                        HttpStatusCode.BadGateway,
                        FeedbackErrorResponse("送信に失敗しました。しばらくしてからもう一度お試しください。"),
                    )
                }
            }
        }.describe {
            requestBody {
                required = true
                description = "metadata is JSON. images is up to 4 WebP, JPEG, or PNG files."
                val metadataSchema = jsonSchema<FeedbackMetadata>()
                val imagesSchema =
                    JsonSchema(
                        type = JsonType.ARRAY,
                        maxItems = FeedbackLimits.IMAGES,
                        items =
                            ReferenceOr.Value(
                                JsonSchema(type = JsonType.STRING, format = "binary"),
                            ),
                    )
                ContentType.MultiPart.FormData {
                    schema =
                        JsonSchema(
                            type = JsonType.OBJECT,
                            required = listOf("metadata"),
                            properties =
                                mapOf(
                                    "metadata" to ReferenceOr.Value(metadataSchema),
                                    "images" to ReferenceOr.Value(imagesSchema),
                                ),
                        )
                }
            }
        }
    }
}

private data class Submission(
    val metadata: String?,
    val images: List<IncomingImage>,
    val metadataTooLarge: Boolean,
)

private suspend fun readSubmission(call: ApplicationCall): Submission {
    try {
        // One limit covers every part. Ktor applies it to files as well as fields,
        // so it stays at the total image budget. Metadata above 32KiB is rejected
        // after this, without keeping a truncated prefix.
        val multipart = call.receiveMultipart(formFieldLimit = FeedbackLimits.TOTAL_IMAGE_BYTES.toLong())
        var metadata: String? = null
        var duplicateMetadata = false
        var metadataTooLarge = false
        val images = mutableListOf<IncomingImage>()
        multipart.forEachPart { part ->
            try {
                when (part.name) {
                    "metadata" -> {
                        if (metadata != null || metadataTooLarge) {
                            duplicateMetadata = true
                        } else {
                            when (val text = metadataText(part)) {
                                MetadataText.Missing -> Unit
                                MetadataText.TooLarge -> metadataTooLarge = true
                                is MetadataText.Value -> metadata = text.text
                            }
                        }
                    }

                    "images" -> {
                        // Keep one past the limit so validation can reject the count
                        // without buffering every extra part.
                        if (images.size <= FeedbackLimits.IMAGES) {
                            images += imagePart(part)
                        }
                    }
                }
            } finally {
                part.release()
            }
        }
        if (duplicateMetadata) metadata = ""
        return Submission(metadata, images, metadataTooLarge)
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        return Submission(metadata = null, images = emptyList(), metadataTooLarge = false)
    }
}

private sealed interface MetadataText {
    data class Value(
        val text: String,
    ) : MetadataText

    data object Missing : MetadataText

    data object TooLarge : MetadataText
}

private suspend fun metadataText(part: PartData): MetadataText =
    when (part) {
        is PartData.FormItem -> {
            val bytes = part.value.encodeToByteArray()
            if (bytes.size > FeedbackLimits.METADATA_BYTES) MetadataText.TooLarge else MetadataText.Value(part.value)
        }

        is PartData.FileItem -> {
            val bytes = readCapped(part, FeedbackLimits.METADATA_BYTES) ?: return MetadataText.TooLarge
            MetadataText.Value(bytes.toString(Charsets.UTF_8))
        }

        else -> {
            MetadataText.Missing
        }
    }

private suspend fun imagePart(part: PartData): IncomingImage {
    if (part !is PartData.FileItem) return IncomingImage.TooLarge
    val bytes = readCapped(part, FeedbackLimits.IMAGE_BYTES) ?: return IncomingImage.TooLarge
    return IncomingImage.File(bytes = bytes, contentType = part.contentType?.toString())
}

private suspend fun readCapped(
    part: PartData.FileItem,
    max: Int,
): ByteArray? {
    val packet = part.provider().readBuffer((max + 1).toLong())
    val bytes = packet.readByteArray()
    if (bytes.size > max) return null
    return bytes
}

/**
 * Reads X-Forwarded-For. Does not overwrite it.
 * The hop counts only when the socket peer is listed in FEEDBACK_TRUSTED_PROXIES.
 */
private fun clientKey(call: ApplicationCall): String =
    clientAddress(
        remoteHost = call.request.local.remoteHost,
        forwardedFor = call.request.headers[HttpHeaders.XForwardedFor],
        trustedPeers = configuredTrustedProxies(),
    )
