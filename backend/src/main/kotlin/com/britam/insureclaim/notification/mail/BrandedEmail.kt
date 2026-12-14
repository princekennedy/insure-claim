package com.britam.insureclaim.notification.mail

data class BrandedEmail(
	val to: String,
	val subject: String,
	val preheader: String,
	val heading: String,
	val intro: String,
	val details: List<Pair<String, String>> = emptyList(),
	val ctaLabel: String? = null,
	val ctaUrl: String? = null,
	val outro: String? = null,
	val footerNote: String = "If you did not expect this email, you can safely ignore it.",
)
