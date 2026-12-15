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
		@Value("\${EMAIL_HOST:smtp.gmail.com}") host: String,
		@Value("\${EMAIL_PORT:587}") port: String,
		@Value("\${EMAIL_USER:}") username: String,
		@Value("\${EMAIL_PASSWORD:\${EMAIL_PWD:}}") password: String,
		@Value("\${EMAIL_ENCRYPTION:starttls}") encryption: String,
		@Value("\${EMAIL_SSL:false}") ssl: String,
	): JavaMailSenderImpl {
		val resolvedPort = port.trim().toIntOrNull() ?: 587
		require(resolvedPort in 1..65535) { "EMAIL_PORT must be between 1 and 65535" }
		val sslEnabled = ssl.trim().ifBlank { "false" }.toBooleanStrictOrNull()
			?: throw IllegalArgumentException("EMAIL_SSL must be true or false")
		val mailProperties = Properties().apply {
			setProperty("mail.smtp.auth", "true")
			when (encryption.trim().lowercase()) {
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
			this.host = host.ifBlank { "smtp.gmail.com" }
			this.port = resolvedPort
			this.username = username
			this.password = password
			javaMailProperties = mailProperties
		}
	}
}
