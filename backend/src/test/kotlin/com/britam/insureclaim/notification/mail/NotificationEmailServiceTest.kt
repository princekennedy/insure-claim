package com.britam.insureclaim.notification.mail

import com.britam.insureclaim.user.User
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class NotificationEmailServiceTest {

	@Test
	fun `welcome email links directly to verification`() {
		val templates = Mockito.mock(EmailTemplateService::class.java)
		val service = NotificationEmailService(templates)
		val user = User(email = "customer@example.com", fullName = "Test User", role = "CUSTOMER")

		service.sendWelcome(user, verifyUrl = "https://app.example/verify-email?token=abc")

		val captor = ArgumentCaptor.forClass(BrandedEmail::class.java)
		Mockito.verify(templates).send(capturedEmail(captor))
		val email = captor.value
		assertEquals("Verify email", email.ctaLabel)
		assertEquals("https://app.example/verify-email?token=abc", email.ctaUrl)
		assertTrue(email.intro.contains("verify your email address"))
	}

	@Test
	fun `welcome email for temporary password keeps login link`() {
		val templates = Mockito.mock(EmailTemplateService::class.java)
		Mockito.`when`(templates.frontendLink("/login")).thenReturn("https://app.example/login")
		val service = NotificationEmailService(templates)
		val user = User(email = "customer@example.com", fullName = "Test User", role = "CUSTOMER")

		service.sendWelcome(user, temporaryPassword = true, verifyUrl = "https://app.example/verify-email?token=abc")

		val captor = ArgumentCaptor.forClass(BrandedEmail::class.java)
		Mockito.verify(templates).send(capturedEmail(captor))
		val email = captor.value
		assertEquals("Open InsureClaim", email.ctaLabel)
		assertEquals("https://app.example/login", email.ctaUrl)
	}

	private fun capturedEmail(captor: ArgumentCaptor<BrandedEmail>): BrandedEmail =
		captor.capture() ?: BrandedEmail(to = "", subject = "", preheader = "", heading = "", intro = "")
}
