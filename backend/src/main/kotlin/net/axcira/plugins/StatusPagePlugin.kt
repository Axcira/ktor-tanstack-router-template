package net.axcira.plugins

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.plugins.requestvalidation.*
import io.ktor.server.plugins.statuspages.*
import io.ktor.server.response.*
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import net.axcira.features.masters.ConflictErrorBody
import net.axcira.features.masters.RequestConflictException
import net.axcira.features.permissions.NoPermissionException

@Serializable
data class ValidationErrorBody(
    val message: String = "Validation failed",
    val reasons: List<String>,
)

fun Application.statusPage() {
    install(StatusPages) {
        val appLog = this@statusPage.log
        exception<RequestValidationException> { call, cause ->
            appLog.info("Validation failed: ${call.request.local.uri}: ${cause.reasons}")
            call.respond(HttpStatusCode.BadRequest, ValidationErrorBody(reasons = cause.reasons))
        }
        exception<NoPermissionException> { call, cause ->
            appLog.warn("Access denied: ${call.request.local.uri}: ${cause.message ?: "unknown"}")
            call.respond(HttpStatusCode.Forbidden)
        }
        exception<RequestConflictException> { call, cause ->
            call.respond(HttpStatusCode.Conflict, ConflictErrorBody(cause.message ?: "競合しています。"))
        }
        exception<Throwable> { call, cause ->
            if (cause is CancellationException) throw cause
            appLog.error("Unhandled exception: ${call.request.local.uri}", cause)
            call.respond(HttpStatusCode.InternalServerError)
        }
    }
}
