package com.britam.insureclaim.user

import com.britam.insureclaim.notification.mail.NotificationEmailService
import com.britam.insureclaim.role.RolePermissionRepository
import com.britam.insureclaim.role.RoleRepository
import com.britam.insureclaim.security.JwtService
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito
import org.springframework.security.crypto.password.PasswordEncoder
import java.security.MessageDigest
import java.util.Base64
import java.util.Optional
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AuthServicePasswordResetTest {

	@Test
	fun `password reset links are hashed and consumed using the hash`() {
		val userRepository = Mockito.mock(UserRepository::class.java)
		val refreshTokenRepository = Mockito.mock(RefreshTokenRepository::class.java)
		val passwordEncoder = Mockito.mock(PasswordEncoder::class.java)
		val jwtService = Mockito.mock(JwtService::class.java)
		val roleRepository = Mockito.mock(RoleRepository::class.java)
		val rolePermissionRepository = Mockito.mock(RolePermissionRepository::class.java)
		val passwordResetEmailService = Mockito.mock(PasswordResetEmailService::class.java)
		val emailVerificationEmailService = Mockito.mock(EmailVerificationEmailService::class.java)
		val passwordResetOtpRepository = Mockito.mock(PasswordResetOtpRepository::class.java)
		val notificationEmailService = Mockito.mock(NotificationEmailService::class.java)

		val user = User(email = "customer@example.com", password = "old-hash", fullName = "Test User", role = "CUSTOMER")
		user.id = 1L

		Mockito.`when`(userRepository.findByEmailIgnoreCase("customer@example.com")).thenReturn(Optional.of(user))
		Mockito.`when`(refreshTokenRepository.findActiveByUser(1L)).thenReturn(emptyList())
		Mockito.`when`(passwordEncoder.encode("StrongPass1!")).thenReturn("new-hash")

		val authService = AuthService(
			userRepository = userRepository,
			refreshTokenRepository = refreshTokenRepository,
			passwordEncoder = passwordEncoder,
			jwtService = jwtService,
			roleRepository = roleRepository,
			rolePermissionRepository = rolePermissionRepository,
			passwordResetEmailService = passwordResetEmailService,
			emailVerificationEmailService = emailVerificationEmailService,
			passwordResetOtpRepository = passwordResetOtpRepository,
			notificationEmailService = notificationEmailService,
		)

		authService.forgotPassword(ForgotPasswordRequest(email = "customer@example.com"))

		val tokenCaptor = ArgumentCaptor.forClass(String::class.java)
		Mockito.verify(passwordResetEmailService).sendResetLink(eqString("customer@example.com"), capturedToken(tokenCaptor))
		val rawToken = tokenCaptor.value
		val expectedHash = hash(rawToken)

		val savedUserCaptor = ArgumentCaptor.forClass(User::class.java)
		Mockito.verify(userRepository).save(savedUserCaptor.capture())
		assertEquals(expectedHash, savedUserCaptor.value.resetToken)

		Mockito.`when`(userRepository.findByResetToken(expectedHash)).thenReturn(Optional.of(user))
		authService.resetPassword(ResetPasswordRequest(token = rawToken, newPassword = "StrongPass1!"))

		Mockito.verify(userRepository).findByResetToken(expectedHash)
		assertNull(user.resetToken)
		assertEquals("new-hash", user.password)
	}

	private fun eqString(value: String): String = Mockito.eq(value) ?: value

	private fun capturedToken(captor: ArgumentCaptor<String>): String = captor.capture() ?: ""

	private fun hash(token: String): String {
		val digest = MessageDigest.getInstance("SHA-256").digest(token.toByteArray(Charsets.UTF_8))
		return Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
	}
}
