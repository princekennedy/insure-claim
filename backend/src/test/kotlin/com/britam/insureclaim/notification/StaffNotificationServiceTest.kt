package com.britam.insureclaim.notification

import com.britam.insureclaim.claim.Claim
import com.britam.insureclaim.claim.ClaimStatusEventRepository
import com.britam.insureclaim.feedback.GarageFeedback
import com.britam.insureclaim.feedback.GarageFeedbackNotificationEmailService
import com.britam.insureclaim.garage.Garage
import com.britam.insureclaim.role.Role
import com.britam.insureclaim.task.ClaimReviewTask
import com.britam.insureclaim.task.ClaimReviewTaskRepository
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserRepository
import java.util.Optional
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito
import org.springframework.mail.MailSendException

class StaffNotificationServiceTest {
	@Test
	fun `smtp failure does not prevent staff notification`() {
		val notifications = Mockito.mock(StaffNotificationRepository::class.java)
		val tasks = Mockito.mock(ClaimReviewTaskRepository::class.java)
		val email = Mockito.mock(GarageFeedbackNotificationEmailService::class.java)
		val recipient = User(role = Role.OFFICER.code)
		val claim = Claim(claimNumber = "CLM-1").apply { id = 1 }
		val garage = Garage(name = "Garage").apply { id = 2 }
		val feedback = GarageFeedback()
		Mockito.`when`(tasks.findByClaimId(1)).thenReturn(Optional.of(ClaimReviewTask(assignee = recipient)))
		Mockito.doThrow(MailSendException("SMTP unavailable")).`when`(email)
			.sendGarageFeedbackReceived(recipient, claim.claimNumber, garage.name, feedback.overallRating, 2)

		StaffNotificationService(
			notifications, tasks, Mockito.mock(ClaimStatusEventRepository::class.java),
			Mockito.mock(UserRepository::class.java), email,
		).notifyGarageFeedback(claim, garage, feedback)

		Mockito.verify(notifications).save(any(StaffNotification::class.java))
	}
}
