package com.britam.insureclaim.user

import com.britam.insureclaim.notification.mail.NotificationEmailService
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder

@Service
class EmailVerificationEmailService(
	private val notifications: NotificationEmailService,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
) {
	fun verificationUrl(token: String): String = UriComponentsBuilder.fromUriString(frontendUrl.trimEnd('/'))
		.path("/verify-email")
		.queryParam("token", token)
		.build()
		.encode()
		.toUriString()

	fun sendVerificationLink(email: String, token: String) {
		notifications.sendVerificationLink(email, verificationUrl(token))
	}
}
