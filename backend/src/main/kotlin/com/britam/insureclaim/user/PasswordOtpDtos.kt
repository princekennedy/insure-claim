package com.britam.insureclaim.user

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

data class ForgotPasswordOtpRequest(
	@field:Email @field:NotBlank val email: String,
)

data class VerifyPasswordOtpRequest(
	@field:Email @field:NotBlank val email: String,
	@field:NotBlank @field:Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits") val otp: String,
)

data class ResetPasswordWithOtpRequest(
	@field:Email @field:NotBlank val email: String,
	@field:NotBlank @field:Pattern(regexp = "^\\d{6}$", message = "OTP must be 6 digits") val otp: String,
	@field:NotBlank @field:Size(min = 10, max = 72) val newPassword: String,
)
