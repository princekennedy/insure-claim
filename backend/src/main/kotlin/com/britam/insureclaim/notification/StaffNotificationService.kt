package com.britam.insureclaim.notification

import com.britam.insureclaim.claim.Claim
import com.britam.insureclaim.claim.ClaimStatus
import com.britam.insureclaim.claim.ClaimStatusEventRepository
import com.britam.insureclaim.feedback.GarageFeedback
import com.britam.insureclaim.feedback.GarageFeedbackNotificationEmailService
import com.britam.insureclaim.garage.Garage
import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.common.ForbiddenException
import com.britam.insureclaim.common.NotFoundException
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserRepository
import com.britam.insureclaim.task.ClaimReviewTaskRepository
import java.time.Instant
import org.slf4j.LoggerFactory
import org.springframework.mail.MailException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class StaffNotificationResponse(
	val id: Long,
	val notificationType: StaffNotificationType,
	val title: String,
	val message: String,
	val targetUrl: String,
	val createdAt: Instant,
	val readAt: Instant?,
)

data class StaffNotificationListResponse(
	val content: List<StaffNotificationResponse>,
	val unreadCount: Long,
)

@Service
class StaffNotificationService(
	private val notifications: StaffNotificationRepository,
	private val reviewTasks: ClaimReviewTaskRepository,
	private val statusEvents: ClaimStatusEventRepository,
	private val users: UserRepository,
	private val feedbackEmailService: GarageFeedbackNotificationEmailService,
) {
	companion object {
		private val log = LoggerFactory.getLogger(StaffNotificationService::class.java)
	}

	@Transactional
	fun notifyGarageFeedback(claim: Claim, garage: Garage, feedback: GarageFeedback) {
		val claimId = requireNotNull(claim.id)
		val recipient = reviewTasks.findByClaimId(claimId).orElse(null)?.assignee
			?.takeIf(User::isStaff)
			?: statusEvents.findByClaimIdOrderByOccurredAtAsc(claimId)
				.filter { it.toStatus == ClaimStatus.GARAGE_ASSIGNED }
				.maxByOrNull { it.occurredAt }
				?.actorId
				?.let { users.findById(it).orElse(null) }
				?.takeIf(User::isStaff)
			?: throw BusinessRuleException(
				"No claim officer is recorded for this garage assignment",
				"CLAIM_OFFICER_NOT_FOUND",
			)

		val claimNumber = claim.claimNumber
		val message = "A customer rated ${garage.name} ${feedback.overallRating.stripTrailingZeros().toPlainString()}/5 for claim $claimNumber."
		notifications.save(
			StaffNotification(
				recipient = recipient,
				title = "New garage feedback",
				message = message,
				targetUrl = "/garages/${requireNotNull(garage.id)}",
			),
		)
		try {
			feedbackEmailService.sendGarageFeedbackReceived(
				recipient = recipient,
				claimNumber = claimNumber,
				garageName = garage.name,
				rating = feedback.overallRating,
				garageId = requireNotNull(garage.id),
			)
		} catch (ex: MailException) {
			log.warn("Could not send garage feedback email for claim {} to {}: {}", claimNumber, recipient.email, ex.message)
		}
	}

	@Transactional(readOnly = true)
	fun listFor(user: User): StaffNotificationListResponse {
		requireStaff(user)
		val recipientId = requireNotNull(user.id)
		return StaffNotificationListResponse(
			content = notifications.findTop20ByRecipientIdOrderByCreatedAtDesc(recipientId)
				.map { it.toResponse() },
			unreadCount = notifications.countByRecipientIdAndReadAtIsNull(recipientId),
		)
	}

	@Transactional
	fun markRead(id: Long, user: User): StaffNotificationResponse {
		requireStaff(user)
		val notification = notifications.findByIdAndRecipientId(id, requireNotNull(user.id))
			?: throw NotFoundException("Staff notification", id)
		if (notification.readAt == null) {
			notification.readAt = Instant.now()
			notifications.save(notification)
		}
		return notification.toResponse()
	}

	private fun requireStaff(user: User) {
		if (!user.isStaff()) throw ForbiddenException("Only insurer staff can access staff notifications")
	}

	private fun StaffNotification.toResponse() = StaffNotificationResponse(
		id = requireNotNull(id),
		notificationType = notificationType,
		title = title,
		message = message,
		targetUrl = targetUrl,
		createdAt = createdAt,
		readAt = readAt,
	)
}
