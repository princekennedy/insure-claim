package com.britam.insureclaim.user

import org.springframework.beans.factory.annotation.Value
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder
import java.nio.charset.StandardCharsets

@Service
class PasswordResetEmailService(
	private val mailSender: JavaMailSender,
	@Value("\${insureclaim.mail.from-address:}") private val configuredFromAddress: String,
	@Value("\${insureclaim.mail.from-name:InsureClaim}") private val configuredFromName: String,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
	@Value("\${EMAIL_USER:}") private val smtpUsername: String,
) {

	fun sendResetLink(email: String, token: String) {
		val fromAddress = configuredFromAddress.ifBlank { smtpUsername }
		require(fromAddress.isNotBlank()) { "EMAIL_FROM_ADDRESS or EMAIL_USER must be configured" }

		val resetUrl = UriComponentsBuilder.fromUriString(frontendUrl.trimEnd('/'))
			.path("/reset-password")
			.queryParam("token", token)
			.build()
			.encode()
			.toUriString()

		val message = mailSender.createMimeMessage()
		val helper = MimeMessageHelper(message, StandardCharsets.UTF_8.name())
		helper.setFrom(fromAddress, configuredFromName.ifBlank { "InsureClaim" })
		helper.setTo(email)
		helper.setSubject("Reset your InsureClaim password")
		helper.setText(
			"""
			We received a request to reset the password for your InsureClaim account.

			Use the link below within one hour to choose a new password:
			$resetUrl

			If you did not request this, you can ignore this email.
			""".trimIndent(),
		)
		mailSender.send(message)
	}
}
