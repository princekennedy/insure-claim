package com.britam.insureclaim.user

import com.britam.insureclaim.common.Auditable
import com.britam.insureclaim.security.CurrentUserResolver
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.responses.ApiResponse as SwaggerResponse
import io.swagger.v3.oas.annotations.responses.ApiResponses
import io.swagger.v3.oas.annotations.security.SecurityRequirements
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@Tag(name = "Authentication", description = "Registration, sign-in, session refresh and password management")
@RestController
@RequestMapping("/api/v1/auth")
class AuthController(
	private val authService: AuthService,
	private val currentUser: CurrentUserResolver,
) {

	@Operation(summary = "Register a new policyholder account")
	@ApiResponses(
		SwaggerResponse(responseCode = "201", description = "Account created and signed in"),
		SwaggerResponse(responseCode = "400", description = "Validation failed"),
		SwaggerResponse(responseCode = "409", description = "Email already registered"),
	)
	@PostMapping("/register")
	@SecurityRequirements
	@Auditable(action = "USER_REGISTER", description = "Registered a new account", entityType = "USER")
	fun register(@Valid @RequestBody request: RegisterRequest): ResponseEntity<TokenResponse> =
		ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request))

	@Operation(summary = "Sign in and receive an access + refresh token pair")
	@SecurityRequirements
	@PostMapping("/login")
	@Auditable(action = "AUTH_LOGIN", description = "Signed in")
	fun login(
		@Valid @RequestBody request: LoginRequest,
		httpRequest: HttpServletRequest,
	): TokenResponse = authService.login(request, httpRequest.getHeader(USER_AGENT), clientIp(httpRequest))

	@Operation(
		summary = "Exchange a refresh token for a new pair",
		description = "The presented refresh token is revoked and replaced. Presenting an already-revoked token revokes every session for that user.",
	)
	@SecurityRequirements
	@PostMapping("/refresh")
	fun refresh(
		@Valid @RequestBody request: RefreshRequest,
		httpRequest: HttpServletRequest,
	): TokenResponse = authService.refresh(request.refreshToken, httpRequest.getHeader(USER_AGENT), clientIp(httpRequest))

	@Operation(summary = "Sign out of the current device")
	@PostMapping("/logout")
	@Auditable(action = "AUTH_LOGOUT", description = "Signed out")
	fun logout(@RequestBody(required = false) request: LogoutRequest?): ResponseEntity<Void> {
		authService.logout(currentUser.requireId(), request?.refreshToken)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Sign out of every device")
	@PostMapping("/logout-all")
	@Auditable(action = "AUTH_LOGOUT_ALL", description = "Signed out of every device")
	fun logoutAll(): ResponseEntity<Void> {
		authService.logoutAll(currentUser.requireId())
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Return the currently authenticated account")
	@GetMapping("/me")
	fun me(): UserResponse {
		val user = authService.findById(currentUser.requireId())
		return UserResponse.from(user, authService.permissionsFor(user.role))
	}

	@Operation(summary = "Change the signed-in user's password")
	@PostMapping("/change-password")
	@Auditable(action = "AUTH_PASSWORD_CHANGE", description = "Changed own password", entityType = "USER")
	fun changePassword(@Valid @RequestBody request: ChangePasswordRequest): ResponseEntity<Void> {
		authService.changePassword(currentUser.requireId(), request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Request a password reset link")
	@PostMapping("/forgot-password")
	@Auditable(action = "AUTH_PASSWORD_FORGOT", description = "Requested a password reset link")
	fun forgotPassword(@Valid @RequestBody request: ForgotPasswordRequest): ResponseEntity<Void> {
		authService.forgotPassword(request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Request a password reset OTP code")
	@PostMapping("/forgot-password/otp")
	@SecurityRequirements
	@Auditable(action = "AUTH_PASSWORD_FORGOT_OTP", description = "Requested a password reset OTP")
	fun forgotPasswordOtp(@Valid @RequestBody request: ForgotPasswordOtpRequest): ResponseEntity<Void> {
		authService.requestPasswordResetOtp(request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Verify a password reset OTP code")
	@PostMapping("/forgot-password/otp/verify")
	@SecurityRequirements
	fun verifyForgotPasswordOtp(@Valid @RequestBody request: VerifyPasswordOtpRequest): ResponseEntity<Void> {
		authService.verifyPasswordResetOtp(request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Reset password using an OTP code")
	@PostMapping("/reset-password/otp")
	@SecurityRequirements
	@Auditable(action = "AUTH_PASSWORD_RESET_OTP", description = "Reset a password with OTP")
	fun resetPasswordWithOtp(@Valid @RequestBody request: ResetPasswordWithOtpRequest): ResponseEntity<Void> {
		authService.resetPasswordWithOtp(request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Reset password using a token")
	@PostMapping("/reset-password")
	@Auditable(action = "AUTH_PASSWORD_RESET", description = "Reset a password with a token")
	fun resetPassword(@Valid @RequestBody request: ResetPasswordRequest): ResponseEntity<Void> {
		authService.resetPassword(request)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Verify an email address using a token")
	@PostMapping("/verify-email")
	@SecurityRequirements
	@Auditable(action = "AUTH_EMAIL_VERIFY", description = "Verified an email address", entityType = "USER")
	fun verifyEmail(@Valid @RequestBody request: VerifyEmailRequest): ResponseEntity<Void> {
		authService.verifyEmail(request.token)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Resend the account verification email")
	@PostMapping("/resend-verification")
	@SecurityRequirements
	@Auditable(action = "AUTH_EMAIL_VERIFICATION_RESEND", description = "Requested a new verification email", entityType = "USER")
	fun resendVerification(@Valid @RequestBody request: ResendVerificationRequest): ResponseEntity<Void> {
		authService.resendVerification(request)
		return ResponseEntity.noContent().build()
	}

	private fun clientIp(request: HttpServletRequest): String =
		request.getHeader("X-Forwarded-For")?.split(",")?.firstOrNull()?.trim()
			?: request.remoteAddr

	private companion object {
		const val USER_AGENT = "User-Agent"
	}
}
