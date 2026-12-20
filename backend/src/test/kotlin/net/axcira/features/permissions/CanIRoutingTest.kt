package net.axcira.features.permissions

import io.ktor.client.call.*
import io.ktor.client.request.*
import io.ktor.http.*
import io.ktor.server.plugins.di.*
import net.axcira.assertStatus
import net.axcira.db.Roles
import net.axcira.extraClient
import net.axcira.features.auth.LoginRequest
import net.axcira.features.users.CreateUserInput
import net.axcira.features.users.UserService
import net.axcira.login
import net.axcira.plugins.dbQuery
import net.axcira.test
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.insertAndGetId
import kotlin.test.Test
import kotlin.test.assertEquals

class CanIRoutingTest {
    @Test
    fun `can-i returns ok when manage articles satisfies create article`() =
        test {
            val database: Database by application.dependencies
            val userService = UserService(database)

            val roleId =
                database.dbQuery {
                    Roles.insertAndGetId {
                        it[name] = "can-i-manage-articles"
                        it[description] = "Manage articles role"
                        it[permissions] = listOf(Permission.ManageArticles)
                    }
                }

            userService.createUser(
                CreateUserInput("can-i-manage@example.com", "password", roleId.value),
            )

            client
                .post("/api/v1/auth/login") {
                    contentType(ContentType.Application.Json)
                    setBody(LoginRequest("can-i-manage@example.com", "password"))
                }.assertStatus(HttpStatusCode.OK)

            val requested: Permission = Permission.CreateArticle
            client
                .post("/api/v1/permissions/can-i") {
                    contentType(ContentType.Application.Json)
                    setBody(requested)
                }.assertStatus(HttpStatusCode.OK)
        }

    @Test
    fun `can-i returns forbidden when permission is missing`() =
        test {
            val database: Database by application.dependencies
            val userService = UserService(database)

            val roleId =
                database.dbQuery {
                    Roles.insertAndGetId {
                        it[name] = "can-i-empty"
                        it[description] = "No permissions"
                        it[permissions] = emptyList()
                    }
                }

            userService.createUser(
                CreateUserInput("can-i-empty@example.com", "password", roleId.value),
            )

            client
                .post("/api/v1/auth/login") {
                    contentType(ContentType.Application.Json)
                    setBody(LoginRequest("can-i-empty@example.com", "password"))
                }.assertStatus(HttpStatusCode.OK)

            val requested: Permission = Permission.ManageUsers
            client
                .post("/api/v1/permissions/can-i") {
                    contentType(ContentType.Application.Json)
                    setBody(requested)
                }.assertStatus(HttpStatusCode.Forbidden)
        }

    @Test
    fun `can-i returns ok for administrator bypass`() =
        test {
            val database: Database by application.dependencies
            val userService = UserService(database)

            val roleId =
                database.dbQuery {
                    Roles.insertAndGetId {
                        it[name] = "can-i-admin"
                        it[description] = "Administrator"
                        it[permissions] = listOf(Permission.Administrator)
                    }
                }

            userService.createUser(
                CreateUserInput("can-i-admin@example.com", "password", roleId.value),
            )

            client
                .post("/api/v1/auth/login") {
                    contentType(ContentType.Application.Json)
                    setBody(LoginRequest("can-i-admin@example.com", "password"))
                }.assertStatus(HttpStatusCode.OK)

            val requested: Permission = Permission.UpdateArticle(true)
            client
                .post("/api/v1/permissions/can-i") {
                    contentType(ContentType.Application.Json)
                    setBody(requested)
                }.assertStatus(HttpStatusCode.OK)
        }

    @Test
    fun `roles list is readable by any authenticated user while mutations require ManageRoles and prevent privilege escalation`() =
        test { reader ->
            val roleManager = extraClient()
            val admin = extraClient()
            try {
                val readerUser = login(reader, "role-reader@example.com", emptyList())
                login(
                    roleManager,
                    "role-manager@example.com",
                    listOf(Permission.ManageRoles, Permission.CreateArticle),
                )
                val adminUser = login(admin, "role-admin@example.com", listOf(Permission.Administrator))
                val readerRoleId = requireNotNull(readerUser.roleId)
                val adminRoleId = requireNotNull(adminUser.roleId)

                // Any authenticated user can list roles
                reader.get("/api/v1/roles").assertStatus(HttpStatusCode.OK)

                // Unprivileged user cannot read a single role, query permissions, or mutate roles
                reader.get("/api/v1/roles/$readerRoleId").assertStatus(HttpStatusCode.Forbidden)
                reader.get("/api/v1/permissions?userid=${readerUser.id}").assertStatus(HttpStatusCode.Forbidden)
                reader
                    .post("/api/v1/roles") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateRoleInput("hijack", "hijack", listOf(Permission.Administrator)))
                    }.assertStatus(HttpStatusCode.Forbidden)

                // ManageRoles can create a role within their own permissions
                val created =
                    roleManager
                        .post("/api/v1/roles") {
                            contentType(ContentType.Application.Json)
                            setBody(CreateRoleInput("writer", "Writer role", listOf(Permission.CreateArticle)))
                        }.assertStatus(HttpStatusCode.Created)
                        .body<RoleDTO>()

                // ManageRoles cannot grant Administrator (which they do not hold) on create or update
                roleManager
                    .post("/api/v1/roles") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateRoleInput("escalate", "Escalate", listOf(Permission.Administrator)))
                    }.assertStatus(HttpStatusCode.Forbidden)
                roleManager
                    .post("/api/v1/roles") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateRoleInput("mixed-a", "Mixed", listOf(Permission.CreateArticle, Permission.Administrator)))
                    }.assertStatus(HttpStatusCode.Forbidden)
                roleManager
                    .post("/api/v1/roles") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateRoleInput("mixed-b", "Mixed", listOf(Permission.Administrator, Permission.CreateArticle)))
                    }.assertStatus(HttpStatusCode.Forbidden)
                roleManager
                    .patch("/api/v1/roles/${created.id}") {
                        contentType(ContentType.Application.Json)
                        setBody("{\"permissions\":[{\"type\":\"Administrator\"}]}")
                    }.assertStatus(HttpStatusCode.Forbidden)

                // ManageRoles cannot modify or delete an existing higher-privilege role or fallback to it
                val adminRoleBefore = admin.get("/api/v1/roles/$adminRoleId").body<RoleDTO>()
                roleManager
                    .patch("/api/v1/roles/$adminRoleId") {
                        contentType(ContentType.Application.Json)
                        setBody("{\"description\":\"Hijacked description\"}")
                    }.assertStatus(HttpStatusCode.Forbidden)
                roleManager
                    .delete("/api/v1/roles/$adminRoleId?fallbackRoleId=$readerRoleId")
                    .assertStatus(HttpStatusCode.Forbidden)
                roleManager
                    .delete("/api/v1/roles/${created.id}?fallbackRoleId=$adminRoleId")
                    .assertStatus(HttpStatusCode.Forbidden)
                assertEquals(adminRoleBefore, admin.get("/api/v1/roles/$adminRoleId").body<RoleDTO>())
                roleManager.get("/api/v1/roles/${created.id}").assertStatus(HttpStatusCode.OK)

                // Administrator can delete roles with any permission
                admin
                    .delete("/api/v1/roles/${created.id}?fallbackRoleId=$readerRoleId")
                    .assertStatus(HttpStatusCode.NoContent)
            } finally {
                roleManager.close()
                admin.close()
            }
        }

    @Test
    fun `user creation and update enforce role permission hierarchy`() =
        test { reader ->
            val userManager = extraClient()
            val admin = extraClient()
            try {
                val readerUser = login(reader, "hierarchy-reader@example.com", emptyList())
                login(userManager, "hierarchy-manager@example.com", listOf(Permission.ManageUsers))
                val adminUser = login(admin, "hierarchy-admin@example.com", listOf(Permission.Administrator))
                val readerRoleId = requireNotNull(readerUser.roleId)
                val adminRoleId = requireNotNull(adminUser.roleId)

                // ManageUsers cannot create a user with an Administrator role
                userManager
                    .post("/api/v1/users/create") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateUserInput("escalated@example.com", "password", adminRoleId))
                    }.assertStatus(HttpStatusCode.Forbidden)

                // ManageUsers can create a user with an unprivileged role
                userManager
                    .post("/api/v1/users/create") {
                        contentType(ContentType.Application.Json)
                        setBody(CreateUserInput("allowed@example.com", "password", readerRoleId))
                    }.assertStatus(HttpStatusCode.Created)

                // ManageUsers cannot update an existing Administrator user or assign Administrator roleId
                userManager
                    .patch("/api/v1/users/update/${adminUser.id}") {
                        contentType(ContentType.Application.Json)
                        setBody("{\"email\":\"hijacked-admin@example.com\"}")
                    }.assertStatus(HttpStatusCode.Forbidden)
                userManager
                    .patch("/api/v1/users/update/${readerUser.id}") {
                        contentType(ContentType.Application.Json)
                        setBody("{\"roleId\":$adminRoleId}")
                    }.assertStatus(HttpStatusCode.Forbidden)
            } finally {
                userManager.close()
                admin.close()
            }
        }
}
