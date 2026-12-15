package net.axcira.features.users

import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode
import io.ktor.server.plugins.di.dependencies
import net.axcira.assertStatus
import net.axcira.db.Roles
import net.axcira.features.permissions.Permission
import net.axcira.features.permissions.RoleDTO
import net.axcira.login
import net.axcira.plugins.dbQuery
import net.axcira.test
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.insertAndGetId
import org.junit.jupiter.api.Test
import kotlin.test.assertEquals

class UserListRoutingTest {
    @Test
    fun `users are searched and filtered on the server before pagination`() =
        test { client ->
            val admin = login(client, "list-admin@example.com", listOf(Permission.Administrator))
            val database: Database by application.dependencies
            val userService = UserService(database)
            val staffRole =
                database
                    .dbQuery {
                        Roles.insertAndGetId {
                            it[name] = "staff"
                            it[description] = "Staff"
                            it[permissions] = emptyList()
                        }
                    }.value
            val created =
                (1..3).map { n ->
                    userService.createUser(CreateUserInput("member-$n@example.com", "password", staffRole))
                }

            // 1 件ずつのページでも、ID 順で 2 ページ目に別のユーザーが来る
            val firstPage = client.get("/api/v1/users?limit=1&offset=0").assertStatus(HttpStatusCode.OK).body<List<UserDTO>>()
            val secondPage = client.get("/api/v1/users?limit=1&offset=1").assertStatus(HttpStatusCode.OK).body<List<UserDTO>>()
            assertEquals(listOf(admin.id), firstPage.map { it.id })
            assertEquals(listOf(created[0].id), secondPage.map { it.id })

            // 1 ページ目に載らないユーザーもメールアドレスで見つかる（大文字小文字は区別しない）
            val searched =
                client
                    .get("/api/v1/users?limit=1&offset=0&q=MEMBER-3")
                    .assertStatus(HttpStatusCode.OK)
                    .body<List<UserDTO>>()
            assertEquals(listOf(created[2].id), searched.map { it.id })

            val byRole =
                client
                    .get("/api/v1/users?limit=10&offset=0&roleId=$staffRole")
                    .assertStatus(HttpStatusCode.OK)
                    .body<List<UserDTO>>()
            assertEquals(created.map { it.id }, byRole.map { it.id })

            client.get("/api/v1/users?roleId=abc").assertStatus(HttpStatusCode.BadRequest)
        }

    @Test
    fun `roles are searched by name or description on the server`() =
        test { client ->
            login(client, "role-list-admin@example.com", listOf(Permission.Administrator))
            val database: Database by application.dependencies
            database.dbQuery {
                Roles.insertAndGetId {
                    it[name] = "auditor"
                    it[description] = "Read-only reviewer"
                    it[permissions] = emptyList()
                }
            }

            val byName = client.get("/api/v1/roles?q=AUDIT").assertStatus(HttpStatusCode.OK).body<List<RoleDTO>>()
            assertEquals(listOf("auditor"), byName.map { it.name })
            val byDescription = client.get("/api/v1/roles?q=reviewer").assertStatus(HttpStatusCode.OK).body<List<RoleDTO>>()
            assertEquals(listOf("auditor"), byDescription.map { it.name })
        }
}
