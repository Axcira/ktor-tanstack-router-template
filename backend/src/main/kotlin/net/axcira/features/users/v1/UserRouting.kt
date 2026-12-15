package net.axcira.features.users.v1

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.auth.*
import io.ktor.server.plugins.di.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.server.sessions.*
import kotlinx.serialization.json.Json
import net.axcira.*
import net.axcira.features.auth.AuthService
import net.axcira.features.auth.DeviceSession
import net.axcira.features.auth.ForceChangePasswordRequest
import net.axcira.features.auth.SESSION_COOKIE_NAME
import net.axcira.features.auth.UserSession
import net.axcira.features.permissions.*
import net.axcira.features.users.CreateUserInput
import net.axcira.features.users.UpdateUserInput
import net.axcira.features.users.UserService
import net.axcira.plugins.Optional
import net.axcira.plugins.ValidationErrorBody
import net.axcira.plugins.isPresent

/**
 * Registers user management and self-profile routes under `/api/v1/users`.
 */
fun Application.users() {
    val userService: UserService by dependencies
    val authService: AuthService by dependencies
    val permissionService: PermissionService by dependencies

    apiRouting("/users") {
        authenticate {
            withPermission<Permission>(Permission.ManageUsers) {
                /**
                 * Get users ordered by id with pagination.
                 * Optional q filters by email (case-insensitive substring) and roleId filters by role, before pagination.
                 *
                 * OperationID: getUsersV1
                 */
                get {
                    val pagination =
                        Pagination(
                            call.request.queryParameters["limit"]?.toIntOrNull() ?: 20,
                            call.request.queryParameters["offset"]?.toIntOrNull() ?: 0,
                        )
                    val q =
                        call.request.queryParameters["q"]
                            ?.trim()
                            ?.takeIf { it.isNotEmpty() }
                    val roleIdRaw = call.request.queryParameters["roleId"]
                    val roleId = roleIdRaw?.toUIntOrNull()
                    if (roleIdRaw != null && roleId == null) {
                        return@get call.respond(HttpStatusCode.BadRequest, "roleId must be a positive integer")
                    }
                    val allUsers = userService.getAllUsers(pagination, q, roleId)
                    call.respond(allUsers)
                }

                /**
                 * Get a user by ID
                 *
                 * OperationID: getUserByIdV1
                 */
                get("/{id}") {
                    val id =
                        call.parameters["id"]?.toUIntOrNull()
                            ?: return@get call.respond(HttpStatusCode.BadRequest)
                    val user = userService.findById(id) ?: return@get call.respond(HttpStatusCode.NotFound, "User not found")
                    call.respond(user)
                }

                /**
                 * Create a new user
                 *
                 * OperationID: createUserV1
                 */
                post("/create") {
                    val callerPermissions =
                        call.principal<UserSession>()?.permissions ?: throw IllegalArgumentException("User not authenticated")
                    val user = call.receive<CreateUserInput>()
                    val targetRole =
                        permissionService.getRoleById(user.roleId)
                            ?: return@post call.respond(HttpStatusCode.BadRequest, "Role not found")
                    if (!callerPermissions.satisfiesAll(targetRole.permissions)) {
                        call.respond(HttpStatusCode.Forbidden)
                        return@post
                    }
                    val createdUser = userService.createUser(user)
                    call.respond(HttpStatusCode.Created, createdUser)
                }

                /**
                 * Update a user by ID
                 *
                 * OperationID: updateUserV1
                 */
                patch("/update/{id}") {
                    val callerPermissions =
                        call.principal<UserSession>()?.permissions ?: throw IllegalArgumentException("User not authenticated")
                    val id = call.parameters["id"]?.toUIntOrNull() ?: throw IllegalArgumentException("No id found")
                    val existingUser =
                        userService.findById(id)
                            ?: return@patch call.respond(HttpStatusCode.NotFound, "User not found")
                    val currentRole =
                        existingUser.roleId?.let { permissionService.getRoleById(it) }
                    if (currentRole != null && !callerPermissions.satisfiesAll(currentRole.permissions)) {
                        call.respond(HttpStatusCode.Forbidden)
                        return@patch
                    }
                    val user = call.receive<UpdateUserInput>()
                    if (user.roleId is Optional.Present) {
                        val targetRole =
                            permissionService.getRoleById(user.roleId.value)
                                ?: return@patch call.respond(HttpStatusCode.BadRequest, "Role not found")
                        if (!callerPermissions.satisfiesAll(targetRole.permissions)) {
                            call.respond(HttpStatusCode.Forbidden)
                            return@patch
                        }
                    }
                    when (userService.update(id, user)) {
                        is UpdateResult.Success, is UpdateResult.NotModified -> call.respond(HttpStatusCode.NoContent)
                        is UpdateResult.NotFound -> call.respond(HttpStatusCode.NotFound, "User not found")
                    }
                }

                /**
                 * Delete a user by ID
                 *
                 * OperationID: deleteUserV1
                 */
                delete("/delete/{id}") {
                    val id = call.parameters["id"]?.toUIntOrNull() ?: throw IllegalArgumentException("No id found")
                    userService.delete(id)
                    call.respond(HttpStatusCode.NoContent)
                }

                /**
                 * Replace another user's password without the current one.
                 * Requires ManageUsers. When logoutSessions is true, every account session for that user must sign in again.
                 * Those slots are kept with requiresReauth and return ACCOUNT_REAUTH_REQUIRED until that account signs in again.
                 * Omitted or false leaves their sessions in place.
                 *
                 * OperationID: forceChangePasswordV1
                 */
                post("/{id}/password") {
                    val id = call.parameters["id"]?.toUIntOrNull() ?: throw IllegalArgumentException("No id found")
                    val request = call.receive<ForceChangePasswordRequest>()
                    val changed =
                        authService.forceChangePassword(
                            userId = id,
                            newPassword = request.newPassword,
                            logoutSessions = request.logoutSessions,
                        )
                    if (changed) {
                        call.respond(HttpStatusCode.NoContent)
                    } else {
                        // The generated client JSON-parses every non-empty body. Plain text throws
                        // before the form can see status 404.
                        call.respond(HttpStatusCode.NotFound, Json.encodeToString("User not found"))
                    }
                }
            }

            /**
             * Get current user
             *
             * OperationID: getSelfV1
             */
            get("/me") {
                val principal = call.principal<UserSession>() ?: throw IllegalArgumentException("User not authenticated")
                call.respond(principal)
            }

            /**
             * Update the current user
             *
             * OperationID: updateMeV1
             */
            put("/me") {
                val principal = call.principal<UserSession>() ?: throw IllegalArgumentException("User not authenticated")
                val userId = principal.user.id
                val user = call.receive<UpdateUserInput>()
                if (user.password.isPresent()) {
                    call.respond(
                        HttpStatusCode.BadRequest,
                        ValidationErrorBody(
                            reasons = listOf("password must be changed with POST /api/v1/auth/password"),
                        ),
                    )
                    return@put
                }
                if (user.roleId.isPresent()) {
                    call.respond(
                        HttpStatusCode.BadRequest,
                        ValidationErrorBody(
                            reasons = listOf("roleId cannot be changed with PUT /api/v1/users/me"),
                        ),
                    )
                    return@put
                }
                userService.update(userId, user)
                call.respond(HttpStatusCode.NoContent)
            }

            /**
             * Delete the current user
             *
             * OperationID: deleteMeV1
             */
            delete("/me") {
                val principal = call.principal<UserSession>() ?: throw IllegalArgumentException("User not authenticated")
                val userId = principal.user.id
                val deviceSessionId = call.request.cookies[SESSION_COOKIE_NAME]
                userService.delete(userId)
                val keepDevice = deviceSessionId != null && authService.hasActiveAccounts(deviceSessionId)
                if (!keepDevice) {
                    call.sessions.clear<DeviceSession>()
                }
                call.respond(HttpStatusCode.NoContent)
            }
        }
    }
}
