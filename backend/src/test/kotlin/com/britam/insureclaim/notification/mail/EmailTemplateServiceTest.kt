package com.britam.insureclaim.notification.mail

import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito
import org.springframework.mail.javamail.JavaMailSender
import jakarta.mail.Session
import jakarta.mail.internet.MimeMessage
import jakarta.mail.internet.MimeMultipart
import java.util.Properties
import kotlin.test.assertTrue

class EmailTemplateServiceTest {
	@Test
	fun `renders branded html with logo cid and cta`() {
		val mailSender = Mockito.mock(JavaMailSender::class.java)
		val message = MimeMessage(Session.getInstance(Properties()))
		Mockito.`when`(mailSender.createMimeMessage()).thenReturn(message)
		val service = EmailTemplateService(
			mailSender = mailSender,
			configuredFromAddress = "no-reply@example.com",
			configuredFromName = "Britam InsureClaim",
			smtpUsername = "",
			frontendUrl = "https://app.example",
		)

		service.send(
			BrandedEmail(
				to = "customer@example.com",
				subject = "Test",
				preheader = "pre",
				heading = "Hello",
				intro = "Intro",
				details = listOf("Claim" to "CLM-1"),
				ctaLabel = "Open",
				ctaUrl = "https://app.example/x",
			)
		)

		val captor = ArgumentCaptor.forClass(MimeMessage::class.java)
		Mockito.verify(mailSender).send(captor.capture())
		val multipart = captor.value.content as MimeMultipart
		val bodyPart = multipart.getBodyPart(0)
		val related = bodyPart.content as MimeMultipart
		val html = (related.getBodyPart(0).content as String)
		assertTrue(html.contains("Britam InsureClaim"))
		assertTrue(html.contains("cid:brand-logo"))
		assertTrue(html.contains("CLM-1"))
		assertTrue(html.contains("https://app.example/x"))
	}
}
