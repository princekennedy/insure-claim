package com.britam.insureclaim.user

import jakarta.mail.Message
import jakarta.mail.Session
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.mail.javamail.JavaMailSender
import java.util.Properties
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PasswordResetEmailServiceTest {

	@Test
	fun `sends reset link to configured frontend with token`() {
		val mailSender = Mockito.mock(JavaMailSender::class.java)
		val message = MimeMessage(Session.getInstance(Properties()))
		Mockito.`when`(mailSender.createMimeMessage()).thenReturn(message)
		val service = PasswordResetEmailService(
			mailSender = mailSender,
			configuredFromAddress = "no-reply@example.com",
			configuredFromName = "InsureClaim",
			frontendUrl = "https://app.example/",
			smtpUsername = "smtp@example.com",
		)

		service.sendResetLink("customer@example.com", "reset-token")

		assertEquals("no-reply@example.com", (message.from.single() as InternetAddress).address)
		assertEquals("customer@example.com", message.getRecipients(Message.RecipientType.TO).single().toString())
		assertEquals("Reset your InsureClaim password", message.subject)
		assertTrue((message.content as String).contains("https://app.example/reset-password?token=reset-token"))
		Mockito.verify(mailSender).send(message)
	}
}
