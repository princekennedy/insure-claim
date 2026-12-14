package com.britam.insureclaim.user

import org.springframework.data.jpa.repository.JpaRepository
import java.time.Instant

interface PasswordResetOtpRepository : JpaRepository<PasswordResetOtp, Long> {
	fun findTopByEmailOrderByCreatedAtDesc(email: String): PasswordResetOtp?
	fun deleteByEmail(email: String)
	fun deleteByExpiresAtBefore(cutoff: Instant): Long
}
