package com.britam.insureclaim.feedback

import com.britam.insureclaim.user.User
import java.math.BigDecimal
import java.nio.charset.StandardCharsets
import org.springframework.beans.factory.annotation.Value
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder

@Service
class GarageFeedbackNotificationEmailService(
	private val mailSender: JavaMailSender,
	@Value("\${insureclaim.mail.from-address:}") private val configuredFromAddress: String,
	@Value("\${insureclaim.mail.from-name:InsureClaim}") private val configuredFromName: String,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
	@Value("\${EMAIL_USER:}") private val smtpUsername: String,
) {
	fun sendGarageFeedbackReceived(
		recipient: User,
		claimNumber: String,
		garageName: String,
		rating: BigDecimal,
		garageId: Long,
	) {
		val fromAddress = configuredFromAddress.ifBlank { smtpUsername }
		require(fromAddress.isNotBlank()) { "EMAIL_FROM_ADDRESS or EMAIL_USER must be configured" }

		val garageUrl = UriComponentsBuilder.fromUriString(frontendUrl.trimEnd('/'))
			.path("/garages/{garageId}")
			.buildAndExpand(garageId)
			.encode()
			.toUriString()
		val message = mailSender.createMimeMessage()
		val helper = MimeMessageHelper(message, StandardCharsets.UTF_8.name())
		helper.setFrom(fromAddress, configuredFromName.ifBlank { "InsureClaim" })
		helper.setTo(recipient.email)
		helper.setSubject("New garage feedback for claim $claimNumber")
		helper.setText(
			"""
			A customer has submitted feedback for $garageName on claim $claimNumber.
			Overall rating: ${rating.stripTrailingZeros().toPlainString()} out of 5.

			View the garage and its feedback:
			$garageUrl
			""".trimIndent(),
		)
		mailSender.send(message)
	}
}
