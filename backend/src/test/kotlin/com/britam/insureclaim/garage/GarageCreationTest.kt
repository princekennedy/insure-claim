package com.britam.insureclaim.garage

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.context.WebApplicationContext

@SpringBootTest(properties = [
	"spring.datasource.url=jdbc:h2:mem:garage-creation;DB_CLOSE_DELAY=-1;NON_KEYWORDS=YEAR",
	"spring.datasource.username=sa",
	"spring.datasource.password=",
	"spring.datasource.driver-class-name=org.h2.Driver",
	"spring.jpa.hibernate.ddl-auto=create-drop",
	"spring.flyway.enabled=false",
	"insureclaim.seed.enabled=false",
])
@Transactional
class GarageCreationTest(
	@Autowired private val context: WebApplicationContext,
	@Autowired private val garages: GarageRepository,
	@Autowired private val service: GarageService,
) {
	@Test
	fun `staff can create garages visible in the directory but customers cannot`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val body = """{"name":" Workshop ","address":" Main Street ","city":" Colombo ","contactPhone":" 123456 ","contactEmail":"workshop@example.com"}"""

		for (role in listOf("AGENT", "INSURER_ADMIN", "ADMIN", "OFFICER", "MANAGER")) {
			mvc.perform(post("/api/v1/garages").with(user("staff").roles(role))
				.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated)
		}
		mvc.perform(post("/api/v1/garages").with(user("customer").roles("CUSTOMER"))
			.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isForbidden)

		val result = service.searchGarages("Colombo", "Workshop", 0, 20)
		assertEquals(5, result.content.size)
		assertEquals(5, result.content.map { it.code }.toSet().size)
		assertTrue(result.content.all { it.name == "Workshop" && it.address == "Main Street" && it.acceptingWork })
		assertEquals(5L, garages.count())
	}

	@Test
	fun `invalid garage details are rejected`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val bodies = listOf(
			"""{"name":"  ","address":"Main Street","city":"Colombo","contactPhone":"123"}""",
			"""{"name":"Workshop","address":"Main Street","city":"Colombo","contactPhone":"123","contactEmail":"invalid"}""",
		)
		for (body in bodies) {
			mvc.perform(post("/api/v1/garages").with(user("staff").roles("AGENT"))
				.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isBadRequest)
		}
		assertEquals(0L, garages.count())
	}
}
