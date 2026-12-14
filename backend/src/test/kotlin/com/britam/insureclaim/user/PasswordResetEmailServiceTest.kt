package com.britam.insureclaim.user

import com.britam.insureclaim.notification.mail.NotificationEmailService
import org.junit.jupiter.api.Test
import org.mockito.Mockito

class PasswordResetEmailServiceTest {

	@Test
	fun `sends reset link to configured frontend with token`() {
		val notifications = Mockito.mock(NotificationEmailService::class.java)
		val service = PasswordResetEmailService(
			notifications = notifications,
			frontendUrl = "https://app.example/",
		)

		service.sendResetLink("customer@example.com", "reset-token")

		Mockito.verify(notifications).sendPasswordResetLink(
			"customer@example.com",
			"https://app.example/reset-password?token=reset-token",
		)
	}
}
