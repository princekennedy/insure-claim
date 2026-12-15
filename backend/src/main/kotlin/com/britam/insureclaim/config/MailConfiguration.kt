package com.britam.insureclaim.config

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.mail.javamail.JavaMailSenderImpl
import java.util.Properties

@Configuration
class MailConfiguration {

	@Bean
	fun javaMailSender(
		@Value("\${spring.mail.host:smtp.gmail.com}") host: String,
		@Value("\${spring.mail.port:587}") port: String,
		@Value("\${spring.mail.username:}") username: String,
		@Value("\${spring.mail.password:}") password: String,
		@Value("\${EMAIL_ENCRYPTION:starttls}") encryption: String,
		@Value("\${EMAIL_SSL:false}") ssl: String,
	): JavaMailSenderImpl {
		val resolvedPort = port.trim().toIntOrNull() ?: 587
		require(resolvedPort in 1..65535) { "EMAIL_PORT must be between 1 and 65535" }
		val sslEnabled = ssl.trim().ifBlank { "false" }.toBooleanStrictOrNull()
			?: throw IllegalArgumentException("EMAIL_SSL must be true or false")
		val resolvedEncryption = encryption.trim().ifBlank { "starttls" }.lowercase()
		val mailProperties = Properties().apply {
			setProperty("mail.smtp.auth", "true")
			when (resolvedEncryption) {
				"starttls" -> {
					require(!sslEnabled) { "EMAIL_SSL must be false when EMAIL_ENCRYPTION is starttls" }
					setProperty("mail.smtp.starttls.enable", "true")
					setProperty("mail.smtp.starttls.required", "true")
				}
				"ssl" -> {
					require(sslEnabled) { "EMAIL_SSL must be true when EMAIL_ENCRYPTION is ssl" }
					setProperty("mail.smtp.ssl.enable", "true")
				}
				else -> throw IllegalArgumentException("EMAIL_ENCRYPTION must be starttls or ssl")
			}
		}

		return JavaMailSenderImpl().apply {
			this.host = host.trim().ifBlank { "smtp.gmail.com" }
			this.port = resolvedPort
			this.username = username
			this.password = password
			javaMailProperties = mailProperties
		}
	}
}
