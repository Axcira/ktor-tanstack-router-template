package net.axcira.features.health

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import net.axcira.plugins.dbQuery
import net.axcira.plugins.skipDatabase
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.transactions.TransactionManager
import org.slf4j.LoggerFactory

@Serializable
data class HealthResponse(
    val status: String,
    val database: String,
)

class HealthService(
    private val database: Database,
) {
    private val log = LoggerFactory.getLogger(HealthService::class.java)

    /**
     * Liveness/readiness-style check: pings the injected database with `SELECT 1`.
     * When [skipDatabase] is set and the ping fails (OpenAPI codegen), reports `database=skipped`
     * so tooling stays healthy without a live Postgres.
     */
    @Suppress("TooGenericExceptionCaught") // Ping failures vary by driver; any failure means down/skipped.
    suspend fun check(): HealthResponse =
        try {
            database.dbQuery {
                TransactionManager.current().exec("SELECT 1")
            }
            HealthResponse(status = "ok", database = "up")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val detail = e.message ?: "unknown"
            if (skipDatabase) {
                log.debug("Database ping skipped (SKIP_DATABASE): $detail")
                HealthResponse(status = "ok", database = "skipped")
            } else {
                log.warn("Database ping failed: $detail")
                HealthResponse(status = "unhealthy", database = "down")
            }
        }
}
