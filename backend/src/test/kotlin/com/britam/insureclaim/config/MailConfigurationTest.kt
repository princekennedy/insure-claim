package com.britam.insureclaim.config

import kotlin.test.Test
import kotlin.test.assertEquals
import org.springframework.core.env.MapPropertySource
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.io.support.ResourcePropertySource

class MailConfigurationTest {
	@Test
	fun `mail host is trimmed before use`() {
		val configuration = MailConfiguration()
		assertEquals("smtp.gmail.com", configuration.javaMailSender(" smtp.gmail.com ", "587", "", "", "starttls", "false").host)
		assertEquals("smtp.gmail.com", configuration.javaMailSender(" ", "587", "", "", "starttls", "false").host)
	}

	@Test
	fun `mail password accepts documented variable and retains existing precedence`() {
		for (testProfile in listOf(false, true)) {
			val environment = StandardEnvironment()
			environment.propertySources.addFirst(MapPropertySource("test-email", mapOf("EMAIL_PWD" to "fallback")))
			environment.propertySources.addFirst(ResourcePropertySource("classpath:application.properties"))
			if (testProfile) environment.propertySources.addFirst(ResourcePropertySource("classpath:application-test.properties"))
			assertEquals("fallback", environment.getProperty("spring.mail.password"))
			environment.propertySources.addFirst(MapPropertySource("existing-password", mapOf("EMAIL_PASSWORD" to "existing")))
			assertEquals("existing", environment.getProperty("spring.mail.password"))
		}
	}
}
