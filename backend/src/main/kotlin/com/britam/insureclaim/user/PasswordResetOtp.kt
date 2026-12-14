package com.britam.insureclaim.user

import com.britam.insureclaim.common.BaseEntity
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.FetchType
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "password_reset_otps")
class PasswordResetOtp(
	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_id", nullable = false)
	var user: User = User(),

	@Column(name = "email", nullable = false, length = 255)
	var email: String = "",

	@Column(name = "otp_hash", nullable = false, length = 128)
	var otpHash: String = "",

	@Column(name = "expires_at", nullable = false)
	var expiresAt: Instant = Instant.now(),

	@Column(name = "consumed_at")
	var consumedAt: Instant? = null,

	@Column(name = "attempts", nullable = false)
	var attempts: Int = 0,

	@Column(name = "created_at", nullable = false, updatable = false)
	var createdAt: Instant = Instant.now(),
) : BaseEntity() {
	fun isExpired(now: Instant = Instant.now()): Boolean = expiresAt.isBefore(now)
	fun isConsumed(): Boolean = consumedAt != null
}
