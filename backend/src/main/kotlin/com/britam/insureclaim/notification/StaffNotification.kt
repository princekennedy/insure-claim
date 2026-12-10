package com.britam.insureclaim.notification

import com.britam.insureclaim.common.BaseEntity
import com.britam.insureclaim.user.User
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import java.time.Instant
import org.springframework.data.jpa.repository.JpaRepository

enum class StaffNotificationType {
	GARAGE_FEEDBACK_RECEIVED,
}

@Entity
@Table(name = "staff_notifications")
class StaffNotification(
	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "recipient_id", nullable = false)
	var recipient: User = User(),

	@Enumerated(EnumType.STRING)
	@Column(name = "notification_type", nullable = false, length = 48)
	var notificationType: StaffNotificationType = StaffNotificationType.GARAGE_FEEDBACK_RECEIVED,

	@Column(name = "title", nullable = false, length = 160)
	var title: String = "",

	@Column(name = "message", nullable = false, length = 500)
	var message: String = "",

	@Column(name = "target_url", nullable = false, length = 512)
	var targetUrl: String = "",

	@Column(name = "created_at", nullable = false, updatable = false)
	var createdAt: Instant = Instant.now(),

	@Column(name = "read_at")
	var readAt: Instant? = null,
) : BaseEntity()

interface StaffNotificationRepository : JpaRepository<StaffNotification, Long> {
	fun findTop20ByRecipientIdOrderByCreatedAtDesc(recipientId: Long): List<StaffNotification>
	fun countByRecipientIdAndReadAtIsNull(recipientId: Long): Long
	fun findByIdAndRecipientId(id: Long, recipientId: Long): StaffNotification?
}
