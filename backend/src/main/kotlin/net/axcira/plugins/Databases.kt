package net.axcira.plugins

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.transactions.TransactionManager
import org.jetbrains.exposed.v1.jdbc.transactions.suspendTransaction
import org.slf4j.LoggerFactory

private val log = LoggerFactory.getLogger("Databases")

val skipDatabase = System.getenv("SKIP_DATABASE") == "true"
val host = System.getenv("DB_HOST") ?: "localhost"
val port = System.getenv("DB_PORT")?.toInt() ?: 5432
val dbName = System.getenv("DB_NAME") ?: "postgres"
val user = System.getenv("DB_USER") ?: "postgres"
val pass = System.getenv("DB_PASSWORD") ?: "password"
val maxPoolSize = System.getenv("DB_MAX_POOL_SIZE")?.toIntOrNull()?.takeIf { it > 0 } ?: 10
val url = "jdbc:postgresql://$host:$port/$dbName"

private val databaseLock = Any()

@Volatile
private var currentDataSource: HikariDataSource? = null

@Volatile
private var currentDatabase: Database? = null

private val shutdownHookRegistered by
    lazy {
        Runtime.getRuntime().addShutdownHook(
            Thread {
                closeDatabase()
            },
        )
    }

private fun createHikariConfig() =
    HikariConfig().apply {
        this.driverClassName = "org.postgresql.Driver"
        this.jdbcUrl = url
        this.username = user
        this.password = pass

        maximumPoolSize = maxPoolSize
        isAutoCommit = false
        initializationFailTimeout = if (skipDatabase) -1 else 1
        validate()
    }

val hikariConfig by lazy { createHikariConfig() }

val dataSource: HikariDataSource
    get() =
        currentDataSource ?: synchronized(databaseLock) {
            currentDataSource ?: run {
                if (!skipDatabase) {
                    awaitJdbcConnectivity(url, user, pass)
                }
                HikariDataSource(createHikariConfig()).also { ds ->
                    shutdownHookRegistered
                    currentDataSource = ds
                }
            }
        }

val database: Database
    get() =
        currentDatabase ?: synchronized(databaseLock) {
            currentDatabase ?: run {
                val ds = dataSource
                if (!skipDatabase) {
                    Flyway
                        .configure()
                        .dataSource(ds)
                        .locations("classpath:db/migration")
                        .load()
                        .migrate()
                }
                Database.connect(ds).also { db ->
                    currentDatabase = db
                }
            }
        }

fun database() = database

/**
 * Closes the initialized [database] and [dataSource] if they were created,
 * and clears cached references so a subsequent startup in the same classloader can reinitialize them.
 */
fun closeDatabase() {
    synchronized(databaseLock) {
        currentDatabase?.let { db ->
            currentDatabase = null
            runCatching { TransactionManager.closeAndUnregister(db) }
                .onFailure { e -> log.warn("Failed to close and unregister database", e) }
        }
        currentDataSource?.let { ds ->
            currentDataSource = null
            runCatching { ds.close() }
                .onFailure { e -> log.warn("Failed to close data source", e) }
        }
    }
}

/**
 * Truncates all application tables in the public schema while keeping the schema and
 * Flyway history intact. Faster than Flyway clean + migrate for test isolation.
 */
fun javax.sql.DataSource.truncateAllTables() {
    connection.use { connection ->
        val previousAutoCommit = connection.autoCommit
        try {
            // autoCommit=true so TRUNCATE is its own transaction and cannot race with a
            // later commit on this connection when returned to a pool with isAutoCommit=false.
            connection.autoCommit = true
            connection.createStatement().use { statement ->
                statement.execute(
                    """
                    DO $$
                    DECLARE
                        stmt text;
                    BEGIN
                        SELECT 'TRUNCATE TABLE ' || string_agg(format('%I', tablename), ', ')
                                   || ' RESTART IDENTITY CASCADE'
                        INTO stmt
                        FROM pg_tables
                        WHERE schemaname = 'public'
                          AND tablename <> 'flyway_schema_history';

                        IF stmt IS NOT NULL THEN
                            EXECUTE stmt;
                        END IF;
                    END $$;
                    """.trimIndent(),
                )
            }
        } finally {
            connection.autoCommit = previousAutoCommit
        }
    }
}

/**
 * Runs [block] against this database on the I/O dispatcher.
 *
 * @param block Database operations to run.
 * @return The value returned by [block].
 * @throws Exception Any exception thrown while [block] runs.
 */
suspend fun <T> Database.dbQuery(block: suspend Database.() -> T) =
    withContext(Dispatchers.IO) {
        suspendTransaction(this@dbQuery) {
            block()
        }
    }
