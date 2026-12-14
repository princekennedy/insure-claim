package com.britam.insureclaim.feedback

import com.britam.insureclaim.notification.mail.NotificationEmailService
import com.britam.insureclaim.user.User
import java.math.BigDecimal
import org.springframework.stereotype.Service

@Service
class GarageFeedbackNotificationEmailService(
	private val notificationEmailService: NotificationEmailService,
) {
	fun sendGarageFeedbackReceived(
		recipient: User,
		claimNumber: String,
		garageName: String,
		rating: BigDecimal,
		garageId: Long,
	) {
		notificationEmailService.sendGarageFeedbackToStaff(recipient, claimNumber, garageName, rating, garageId)
	}
}
