package com.britam.insureclaim.notification.mail

import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito
import org.springframework.mail.javamail.JavaMailSender
import jakarta.mail.Part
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
		val contents = stringContents(captor.value)
		assertTrue(contents.any { it.contains("Britam InsureClaim") })
		assertTrue(contents.any { it.contains("cid:brand-logo") })
		assertTrue(contents.any { it.contains("CLM-1") })
		assertTrue(contents.any { it.contains("https://app.example/x") })
	}

	private fun stringContents(part: Part): List<String> = buildList {
		when (val content = part.content) {
			is String -> add(content)
			is MimeMultipart -> (0 until content.count).forEach { index -> addAll(stringContents(content.getBodyPart(index))) }
		}
	}
}
