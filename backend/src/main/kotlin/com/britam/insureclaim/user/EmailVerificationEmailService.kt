package com.britam.insureclaim.user

import org.springframework.beans.factory.annotation.Value
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder
import java.nio.charset.StandardCharsets

@Service
class EmailVerificationEmailService(
	private val mailSender: JavaMailSender,
	@Value("\${insureclaim.mail.from-address:}") private val configuredFromAddress: String,
	@Value("\${insureclaim.mail.from-name:InsureClaim}") private val configuredFromName: String,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
	@Value("\${EMAIL_USER:}") private val smtpUsername: String,
) {

	fun sendVerificationLink(email: String, token: String) {
		val fromAddress = configuredFromAddress.ifBlank { smtpUsername }
		require(fromAddress.isNotBlank()) { "EMAIL_FROM_ADDRESS or EMAIL_USER must be configured" }

		val verifyUrl = UriComponentsBuilder.fromUriString(frontendUrl.trimEnd('/'))
			.path("/verify-email")
			.queryParam("token", token)
			.build()
			.encode()
			.toUriString()

		val message = mailSender.createMimeMessage()
		val helper = MimeMessageHelper(message, StandardCharsets.UTF_8.name())
		helper.setFrom(fromAddress, configuredFromName.ifBlank { "InsureClaim" })
		helper.setTo(email)
		helper.setSubject("Verify your InsureClaim email address")
		helper.setText(
			"""
			Welcome to InsureClaim.

			Please confirm your email address by opening the link below. The link expires in 24 hours:
			$verifyUrl

			If you did not create an account, you can ignore this email.
			""".trimIndent(),
		)
		mailSender.send(message)
	}
}
