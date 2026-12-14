package com.britam.insureclaim.notification.mail

import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ClassPathResource
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.mail.javamail.MimeMessageHelper
import org.springframework.stereotype.Service
import java.nio.charset.StandardCharsets

@Service
class EmailTemplateService(
	private val mailSender: JavaMailSender,
	@Value("\${insureclaim.mail.from-address:}") private val configuredFromAddress: String,
	@Value("\${insureclaim.mail.from-name:Britam InsureClaim}") private val configuredFromName: String,
	@Value("\${EMAIL_USER:}") private val smtpUsername: String,
	@Value("\${insureclaim.frontend-url:http://localhost:3000}") private val frontendUrl: String,
) {
	fun send(email: BrandedEmail) {
		val fromAddress = configuredFromAddress.ifBlank { smtpUsername }
		require(fromAddress.isNotBlank()) { "EMAIL_FROM_ADDRESS or EMAIL_USER must be configured" }

		val message = mailSender.createMimeMessage()
		val helper = MimeMessageHelper(message, true, StandardCharsets.UTF_8.name())
		helper.setFrom(fromAddress, configuredFromName.ifBlank { "Britam InsureClaim" })
		helper.setTo(email.to)
		helper.setSubject(email.subject)
		helper.setText(plainText(email), render(email))
		val logo = ClassPathResource("static/email-logo.png")
		if (logo.exists()) helper.addInline("brand-logo", logo)
		mailSender.send(message)
	}

	fun frontendLink(path: String): String = frontendUrl.trimEnd('/') + (if (path.startsWith("/")) path else "/$path")

	private fun render(email: BrandedEmail): String {
		val details = if (email.details.isEmpty()) "" else """
			<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
				${email.details.joinToString("") { (k, v) -> """
				<tr>
					<td style="padding:12px 14px;background:#f9fafb;color:#6b7280;font-size:13px;font-weight:600;width:38%;border-bottom:1px solid #e5e7eb;">${esc(k)}</td>
					<td style="padding:12px 14px;color:#111827;font-size:14px;border-bottom:1px solid #e5e7eb;">${esc(v)}</td>
				</tr>""" }}
			</table>
		""".trimIndent()

		val cta = if (!email.ctaLabel.isNullOrBlank() && !email.ctaUrl.isNullOrBlank()) """
			<p style="margin:24px 0 8px;">
				<a href="${esc(email.ctaUrl)}" style="display:inline-block;background:#0033A0;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;font-size:14px;">${esc(email.ctaLabel)}</a>
			</p>
			<p style="margin:0;color:#6b7280;font-size:12px;line-height:1.6;word-break:break-word;">If the button doesn't work, copy this link:<br><span style="color:#2563eb;">${esc(email.ctaUrl)}</span></p>
		""".trimIndent() else ""

		val outro = email.outro?.takeIf { it.isNotBlank() }?.let {
			"""<p style="margin:18px 0 0;color:#4b5563;font-size:14px;line-height:1.7;">${esc(it)}</p>"""
		} ?: ""

		return """
<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:#eff6ff;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(email.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(135deg,#eff6ff 0%,#dbeafe 50%,#f0f4f8 100%);padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;box-shadow:0 12px 30px rgba(15,23,42,0.08);">
        <tr>
          <td style="padding:24px 28px;background:#0033A0;color:#ffffff;">
            <img src="cid:brand-logo" alt="Britam" width="44" height="44" style="display:block;border-radius:10px;margin-bottom:14px;">
            <div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;opacity:0.9;">Britam Insurance</div>
            <div style="margin-top:6px;font-size:24px;font-weight:700;line-height:1.3;">${esc(email.heading)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px;">
            <p style="margin:0 0 16px;color:#111827;font-size:15px;line-height:1.75;">${esc(email.intro)}</p>
            $details
            $cta
            $outro
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;">
            <p style="margin:0 0 6px;color:#6b7280;font-size:12px;line-height:1.6;">${esc(email.footerNote)}</p>
            <p style="margin:0;color:#9ca3af;font-size:12px;line-height:1.6;">Britam InsureClaim Portal &bull; With you every step of the way</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
""".trimIndent()
	}

	private fun plainText(email: BrandedEmail): String = buildString {
		appendLine(email.heading)
		appendLine()
		appendLine(email.intro)
		if (email.details.isNotEmpty()) {
			appendLine()
			email.details.forEach { (k, v) -> appendLine("$k: $v") }
		}
		if (!email.ctaUrl.isNullOrBlank()) {
			appendLine()
			appendLine("${email.ctaLabel ?: "Open"}: ${email.ctaUrl}")
		}
		if (!email.outro.isNullOrBlank()) {
			appendLine()
			appendLine(email.outro)
		}
		appendLine()
		appendLine(email.footerNote)
		appendLine("Britam InsureClaim Portal")
	}.trim()

	private fun esc(value: String): String = buildString(value.length) {
		value.forEach { c ->
			when (c) {
				'&' -> append("&amp;")
				'<' -> append("&lt;")
				'>' -> append("&gt;")
				'"' -> append("&quot;")
				'\'' -> append("&#39;")
				else -> append(c)
			}
		}
	}
}
