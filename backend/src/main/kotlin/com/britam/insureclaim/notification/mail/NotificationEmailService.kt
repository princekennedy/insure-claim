package com.britam.insureclaim.notification.mail

import com.britam.insureclaim.claim.Claim
import com.britam.insureclaim.claim.ClaimStatus
import com.britam.insureclaim.user.User
import org.springframework.stereotype.Service
import java.math.BigDecimal

@Service
class NotificationEmailService(
	private val templates: EmailTemplateService,
) {
	fun sendPasswordResetOtp(email: String, otp: String, expiresMinutes: Long) {
		templates.send(BrandedEmail(
			to = email,
			subject = "Your InsureClaim password reset code",
			preheader = "Use this one-time code to reset your password.",
			heading = "Reset your password",
			intro = "We received a request to reset the password for your InsureClaim account. Use the one-time code below to continue.",
			details = listOf("One-time code" to otp, "Expires in" to "$expiresMinutes minutes"),
			outro = "For your security, never share this code with anyone. If you did not request a password reset, you can ignore this email.",
			footerNote = "This code can only be used once and expires soon.",
		))
	}

	fun sendPasswordResetLink(email: String, resetUrl: String) {
		templates.send(BrandedEmail(
			to = email,
			subject = "Reset your InsureClaim password",
			preheader = "Use this secure link to choose a new password.",
			heading = "Reset your password",
			intro = "We received a request to reset the password for your InsureClaim account.",
			ctaLabel = "Reset password",
			ctaUrl = resetUrl,
			outro = "This link expires in 1 hour. If you did not request this, you can ignore this email.",
		))
	}

	fun sendVerificationLink(email: String, verifyUrl: String) {
		templates.send(BrandedEmail(
			to = email,
			subject = "Verify your InsureClaim email address",
			preheader = "Confirm your email address to secure your account.",
			heading = "Verify your email address",
			intro = "Welcome to Britam InsureClaim. Please confirm your email address so we can keep your account secure.",
			ctaLabel = "Verify email",
			ctaUrl = verifyUrl,
			outro = "This link expires in 24 hours. If you did not create an account, you can ignore this email.",
		))
	}

	fun sendWelcome(user: User, temporaryPassword: Boolean = false, verifyUrl: String? = null) {
		val hasVerifyLink = !temporaryPassword && !verifyUrl.isNullOrBlank()
		val intro = when {
			temporaryPassword -> "An administrator has created your Britam InsureClaim account. Please sign in and change your password immediately."
			hasVerifyLink -> "Your Britam InsureClaim account has been created successfully. Please verify your email address to secure your account."
			else -> "Your Britam InsureClaim account has been created successfully. Please verify your email address."
		}
		templates.send(BrandedEmail(
			to = user.email,
			subject = "Welcome to Britam InsureClaim",
			preheader = "Your InsureClaim account is ready.",
			heading = "Welcome to InsureClaim",
			intro = intro,
			details = listOf("Name" to user.fullName, "Email" to user.email, "Account type" to user.role),
			ctaLabel = if (hasVerifyLink) "Verify email" else "Open InsureClaim",
			ctaUrl = if (hasVerifyLink) verifyUrl else templates.frontendLink("/login"),
			outro = "If you did not expect this account, please contact support.",
		))
	}

	fun sendAccountCreatedByAdmin(user: User) {
		templates.send(BrandedEmail(
			to = user.email,
			subject = "Your Britam InsureClaim account has been created",
			preheader = "An administrator created an InsureClaim account for you.",
			heading = "Your account is ready",
			intro = "A Britam InsureClaim administrator created an account for you. Use the password provided by your administrator to sign in.",
			details = listOf("Name" to user.fullName, "Email" to user.email, "Role" to user.role),
			ctaLabel = "Sign in",
			ctaUrl = templates.frontendLink("/login"),
			outro = "For security, change your password after signing in.",
		))
	}

	fun sendClaimSubmitted(customer: User, claim: Claim) {
		templates.send(BrandedEmail(
			to = customer.email,
			subject = "Claim ${claim.claimNumber} submitted",
			preheader = "We received your motor insurance claim.",
			heading = "Claim submitted",
			intro = "Hi ${customer.fullName.ifBlank { "there" }}, we have received your claim. Our team will keep you updated as it progresses.",
			details = claimDetails(claim),
			ctaLabel = "Track claim",
			ctaUrl = templates.frontendLink("/customer/claims/${claim.id}"),
			outro = "You can also track progress from your InsureClaim dashboard.",
		))
	}

	fun sendClaimStatusUpdate(customer: User, claim: Claim, oldStatus: ClaimStatus?, newStatus: ClaimStatus, note: String?) {
		templates.send(BrandedEmail(
			to = customer.email,
			subject = "Claim ${claim.claimNumber} update: ${newStatus.isCustomerVisibleLabel}",
			preheader = "Your claim status has changed.",
			heading = "Claim status update",
			intro = "Hi ${customer.fullName.ifBlank { "there" }}, there is an update on your claim.",
			details = buildList {
				add("Claim number" to claim.claimNumber)
				add("Previous status" to (oldStatus?.isCustomerVisibleLabel ?: "New"))
				add("Current status" to newStatus.isCustomerVisibleLabel)
				note?.takeIf { it.isNotBlank() }?.let { add("Update" to it.take(300)) }
			},
			ctaLabel = "View claim",
			ctaUrl = templates.frontendLink("/customer/claims/${claim.id}"),
		))
	}

	fun sendFeedbackReceived(customer: User, claimNumber: String, garageName: String, rating: BigDecimal) {
		templates.send(BrandedEmail(
			to = customer.email,
			subject = "Thanks for your feedback on claim $claimNumber",
			preheader = "We received your garage feedback.",
			heading = "Feedback received",
			intro = "Thank you for sharing your experience. Your feedback helps us improve service quality.",
			details = listOf(
				"Claim" to claimNumber,
				"Garage" to garageName,
				"Rating" to "${rating.stripTrailingZeros().toPlainString()} / 5",
			),
			ctaLabel = "View my feedback",
			ctaUrl = templates.frontendLink("/customer/feedback"),
		))
	}

	fun sendGarageFeedbackToStaff(recipient: User, claimNumber: String, garageName: String, rating: BigDecimal, garageId: Long) {
		templates.send(BrandedEmail(
			to = recipient.email,
			subject = "New garage feedback for claim $claimNumber",
			preheader = "A customer submitted garage feedback.",
			heading = "New garage feedback",
			intro = "A customer has submitted feedback that may need your review.",
			details = listOf(
				"Claim" to claimNumber,
				"Garage" to garageName,
				"Overall rating" to "${rating.stripTrailingZeros().toPlainString()} / 5",
			),
			ctaLabel = "View garage",
			ctaUrl = templates.frontendLink("/garages/$garageId"),
		))
	}

	private fun claimDetails(claim: Claim): List<Pair<String, String>> = listOf(
		"Claim number" to claim.claimNumber,
		"Status" to claim.status.isCustomerVisibleLabel,
		"Incident type" to claim.incidentType.name.replace('_', ' '),
	)
}
