package com.britam.insureclaim.user

import com.britam.insureclaim.notification.mail.NotificationEmailService
import org.junit.jupiter.api.Test
import org.mockito.Mockito

class EmailVerificationEmailServiceTest {

	@Test
	fun `sends verification link to configured frontend with token`() {
		val notifications = Mockito.mock(NotificationEmailService::class.java)
		val service = EmailVerificationEmailService(
			notifications = notifications,
			frontendUrl = "https://app.example/",
		)

		service.sendVerificationLink("customer@example.com", "verify-token")

		Mockito.verify(notifications).sendVerificationLink(
			"customer@example.com",
			"https://app.example/verify-email?token=verify-token",
		)
	}
}
