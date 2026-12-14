package com.britam.insureclaim.user

import com.britam.insureclaim.notification.mail.NotificationEmailService
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder

@Service
class PasswordResetEmailService(
	private val notifications: NotificationEmailService,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
) {
	fun sendResetLink(email: String, token: String) {
		val resetUrl = UriComponentsBuilder.fromUriString(frontendUrl.trimEnd('/'))
			.path("/reset-password")
			.queryParam("token", token)
			.build()
			.encode()
			.toUriString()
		notifications.sendPasswordResetLink(email, resetUrl)
	}
}
