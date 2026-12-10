package com.britam.insureclaim.notification

import com.britam.insureclaim.security.CurrentUserResolver
import com.britam.insureclaim.user.UserAccountService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/v1/me/notifications")
class StaffNotificationController(
	private val notifications: StaffNotificationService,
	private val currentUser: CurrentUserResolver,
	private val users: UserAccountService,
) {
	@GetMapping
	fun list(): StaffNotificationListResponse =
		notifications.listFor(users.requireUser(currentUser.requireId()))

	@PatchMapping("/{id}/read")
	fun markRead(@PathVariable id: Long): StaffNotificationResponse =
		notifications.markRead(id, users.requireUser(currentUser.requireId()))
}
