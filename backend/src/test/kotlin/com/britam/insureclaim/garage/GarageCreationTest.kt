package com.britam.insureclaim.garage

import com.britam.insureclaim.claim.Claim
import com.britam.insureclaim.claim.ClaimDocument
import com.britam.insureclaim.claim.ClaimDocumentRepository
import com.britam.insureclaim.claim.ClaimDocumentType
import com.britam.insureclaim.claim.ClaimRepository
import com.britam.insureclaim.claim.ClaimStatus
import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.policy.Policy
import com.britam.insureclaim.policy.PolicyRepository
import com.britam.insureclaim.role.Role
import com.britam.insureclaim.security.AuthenticatedUser
import com.britam.insureclaim.task.ClaimReviewTask
import com.britam.insureclaim.task.ClaimReviewTaskRepository
import com.britam.insureclaim.notification.StaffNotificationRepository
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserRepository
import com.britam.insureclaim.vehicle.Vehicle
import com.britam.insureclaim.vehicle.VehicleRepository
import java.math.BigDecimal
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.http.HttpMethod
import org.springframework.mock.web.MockMultipartFile
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.context.WebApplicationContext
import org.springframework.mail.javamail.JavaMailSenderImpl
import jakarta.mail.internet.MimeMessage

@SpringBootTest(properties = [
	"spring.datasource.url=jdbc:h2:mem:garage-creation;DB_CLOSE_DELAY=-1;NON_KEYWORDS=YEAR",
	"spring.datasource.username=sa",
	"spring.datasource.password=",
	"spring.datasource.driver-class-name=org.h2.Driver",
	"spring.jpa.hibernate.ddl-auto=create-drop",
	"spring.flyway.enabled=false",
	"insureclaim.seed.enabled=false",
	"insureclaim.mail.from-address=test@example.com",
])
@Import(RecordingEmailConfiguration::class)
@Transactional
class GarageCreationTest(
	@Autowired private val context: WebApplicationContext,
	@Autowired private val garages: GarageRepository,
	@Autowired private val service: GarageService,
	@Autowired private val users: UserRepository,
	@Autowired private val vehicles: VehicleRepository,
	@Autowired private val policies: PolicyRepository,
	@Autowired private val claims: ClaimRepository,
	@Autowired private val jobs: RepairJobRepository,
	@Autowired private val documents: ClaimDocumentRepository,
	@Autowired private val reviewTasks: ClaimReviewTaskRepository,
	@Autowired private val notifications: StaffNotificationRepository,
	@Autowired private val emailSender: RecordingJavaMailSender,
) {
	@Test
	fun `approval defers the amount until a photographed claim is assigned with a quotation`() {
		val customer = users.save(User(email = "quote-customer@example.com", role = Role.CUSTOMER.code))
		val officer = users.save(User(email = "quote-officer@example.com", role = Role.OFFICER.code))
		val vehicle = vehicles.save(Vehicle(owner = customer, registrationNumber = "QUOTE-VEHICLE", make = "A", model = "B", year = 2020))
		val policy = policies.save(Policy(policyNumber = "QUOTE-POLICY", customer = customer, vehicle = vehicle))
		val claim = claims.save(Claim(claimNumber = "QUOTE-CLAIM", customer = customer, vehicle = vehicle, policy = policy, status = ClaimStatus.UNDER_REVIEW))
		val garage = garages.save(Garage(code = "GAR-QUOTE", name = "Workshop", address = "Main", city = "Colombo", contactPhone = "123"))
		val claimId = requireNotNull(claim.id)
		val garageId = requireNotNull(garage.id)

		val principal = AuthenticatedUser(requireNotNull(officer.id), officer.email, officer.role, "Officer")
		val auth = UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		mvc.perform(patch("/api/v1/claims/$claimId/status").with(authentication(auth))
			.contentType(MediaType.APPLICATION_JSON)
			.content("""{"status":"APPROVED"}"""))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.summary.status").value("APPROVED"))
		assertEquals(null, claim.approvedAmount)
		val request = AssignGarageRequest(garageId = garageId, quotedAmount = BigDecimal("700.00"), approvedAmount = BigDecimal("650.00"))
		val quotation = MockMultipartFile("quotation", "garage-quote.pdf", "application/pdf", "quotation".toByteArray())
		assertEquals("VEHICLE_PHOTO_REQUIRED", assertFailsWith<BusinessRuleException> { service.assignGarage(claimId, request, quotation, officer) }.code)
		documents.save(ClaimDocument(claim = claim, documentType = ClaimDocumentType.DAMAGE_PHOTO, contentType = "image/jpeg", fileName = "photo.jpg", sizeBytes = 1, storagePath = "photo.jpg"))
		assertEquals("QUOTATION_REQUIRED", assertFailsWith<BusinessRuleException> {
			service.assignGarage(claimId, AssignGarageRequest(garageId = garageId, approvedAmount = BigDecimal("650.00")), quotation, officer)
		}.code)
		assertEquals("APPROVED_AMOUNT_REQUIRED", assertFailsWith<BusinessRuleException> {
			service.assignGarage(claimId, AssignGarageRequest(garageId = garageId, quotedAmount = BigDecimal("700.00")), quotation, officer)
		}.code)
		fun requestPart() = MockMultipartFile("request", "", "application/json",
			"""{"garageId":$garageId,"quotedAmount":700,"approvedAmount":650}""".toByteArray())
		mvc.perform(multipart(HttpMethod.PUT, "/api/v1/claims/$claimId/garage")
			.file(requestPart()).with(authentication(auth)))
			.andExpect(status().isBadRequest)
			.andExpect(jsonPath("$.code").value("MISSING_PART"))
		assertTrue(jobs.findByClaimId(claimId).isEmpty)
		assertEquals("EMPTY_FILE", assertFailsWith<BusinessRuleException> {
			service.assignGarage(claimId, request, MockMultipartFile("quotation", "empty.pdf", "application/pdf", byteArrayOf()), officer)
		}.code)
		assertTrue(documents.findByClaimIdOrderByUploadedAtDesc(claimId).none { it.documentType == ClaimDocumentType.REPAIR_QUOTE })
		mvc.perform(multipart(HttpMethod.PUT, "/api/v1/claims/$claimId/garage")
			.file(requestPart()).file(quotation).with(authentication(auth)))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.garage.id").value(garageId))
		val job = jobs.findByClaimId(claimId).orElseThrow()
		assertEquals(0, requireNotNull(job.quotedAmount).compareTo(BigDecimal("700.00")))
		assertEquals(0, requireNotNull(job.approvedAmount).compareTo(BigDecimal("650.00")))
		assertEquals(0, requireNotNull(claim.approvedAmount).compareTo(BigDecimal("650.00")))
		assertEquals(ClaimStatus.GARAGE_ASSIGNED, claim.status)
		val savedQuotation = documents.findByClaimIdOrderByUploadedAtDesc(claimId).single { it.documentType == ClaimDocumentType.REPAIR_QUOTE }
		assertEquals("garage-quote.pdf", savedQuotation.fileName)
	}

	@Test
	fun `staff can create garages visible in the directory but customers cannot`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val body = """{"name":" Workshop ","address":" Main Street ","city":" lilongwe ","contactPhone":" 123456 ","contactEmail":"workshop@example.com"}"""

		for (role in listOf("AGENT", "INSURER_ADMIN", "ADMIN", "OFFICER", "MANAGER")) {
			mvc.perform(post("/api/v1/garages").with(user("staff").roles(role))
				.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated)
				.andExpect(jsonPath("$.city").value("Lilongwe"))
				.andExpect(jsonPath("$.region").value("CENTRAL"))
		}
		mvc.perform(post("/api/v1/garages").with(user("customer").roles("CUSTOMER"))
			.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isForbidden)

		val result = service.searchGarages("Lilongwe", "Workshop", 0, 20)
		assertEquals(5, result.content.size)
		assertEquals(5, result.content.map { it.code }.toSet().size)
		assertTrue(result.content.all { it.name == "Workshop" && it.address == "Main Street" && it.acceptingWork })
		assertTrue(garages.findAll().all { it.region == GarageRegion.CENTRAL })
		assertEquals(5L, garages.count())
	}

	@Test
	fun `invalid garage details are rejected`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val bodies = listOf(
			"""{"name":"  ","address":"Main Street","city":"Colombo","contactPhone":"123"}""",
			"""{"name":"Workshop","address":"Main Street","city":"Colombo","contactPhone":"123","contactEmail":"invalid"}""",
			"""{"name":"Workshop","address":"Main Street","city":"Colombo","contactPhone":"123"}""",
		)
		for (body in bodies) {
			mvc.perform(post("/api/v1/garages").with(user("staff").roles("AGENT"))
				.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isBadRequest)
		}
		assertEquals(0L, garages.count())
	}

	@Test
	fun `all supported cities assign their region on creation`() {
		val expected = mapOf(
			"Mzuzu" to GarageRegion.NORTH,
			"Lilongwe" to GarageRegion.CENTRAL,
			"Blantyre" to GarageRegion.SOUTHERN,
			"Zomba" to GarageRegion.SOUTHERN,
		)
		assertEquals(expected, GarageLocations.cities.associate { it.name to it.region })
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		mvc.perform(get("/api/v1/garages/cities").with(user("staff").roles("AGENT")))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$[0].name").value("Blantyre"))
			.andExpect(jsonPath("$[0].region").value("SOUTHERN"))
		for ((city, region) in expected) {
			val result = service.createGarage(CreateGarageRequest("Workshop", "Main", city, "123"))
			assertEquals(region, result.region)
			assertEquals(region, garages.findById(result.id).orElseThrow().region)
		}
	}

	@Test
	fun `staff removal hides the garage and preserves existing repairs`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val customer = users.save(User(email = "garage-customer@example.com", fullName = "Customer", role = Role.CUSTOMER.code))
		val staff = users.save(User(email = "garage-staff@example.com", fullName = "Staff", role = Role.AGENT.code))
		val vehicle = vehicles.save(Vehicle(owner = customer, registrationNumber = "GAR-VEHICLE", make = "A", model = "B", year = 2020))
		val policy = policies.save(Policy(policyNumber = "GAR-POLICY", customer = customer, vehicle = vehicle))
		val claim = claims.save(Claim(claimNumber = "GAR-CLAIM", customer = customer, vehicle = vehicle, policy = policy))
		val garage = garages.save(Garage(code = "GAR-TEST", name = "Workshop", address = "Main Street", city = "Colombo", contactPhone = "123"))
		val garageId = requireNotNull(garage.id)
		val job = jobs.save(RepairJob(claim = claim, garage = garage, referenceCode = "RJ-TEST"))

		mvc.perform(delete("/api/v1/garages/$garageId").with(user("customer").roles("CUSTOMER")))
			.andExpect(status().isForbidden)
		assertTrue(garages.findById(garageId).orElseThrow().active)

		mvc.perform(delete("/api/v1/garages/$garageId").with(user("staff").roles("AGENT")))
			.andExpect(status().isNoContent)
		assertTrue(service.searchGarages(null, null, 0, 20).empty)
		assertFalse(garages.findById(garageId).orElseThrow().isAcceptingWork)
		assertEquals(garageId, jobs.findById(requireNotNull(job.id)).orElseThrow().garage.id)

		val nextClaim = claims.save(Claim(
			claimNumber = "GAR-NEXT", customer = customer, vehicle = vehicle, policy = policy, status = ClaimStatus.APPROVED,
		))
		val error = assertFailsWith<BusinessRuleException> {
			service.assignGarage(requireNotNull(nextClaim.id), AssignGarageRequest(garageId = garageId), MockMultipartFile("quotation", "quote.pdf", "application/pdf", byteArrayOf(1)), staff)
		}
		assertEquals("GARAGE_NOT_ACCEPTING_WORK", error.code)
		mvc.perform(delete("/api/v1/garages/999999").with(user("staff").roles("AGENT")))
			.andExpect(status().isNotFound)
	}

	@Test
	fun `all staff roles can remove garages`() {
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		for (role in listOf("AGENT", "INSURER_ADMIN", "ADMIN", "OFFICER", "MANAGER", "STAFF")) {
			val garage = garages.save(Garage(code = "GAR-$role", name = "Workshop", address = "Main", city = "Colombo", contactPhone = "123"))
			mvc.perform(delete("/api/v1/garages/${garage.id}").with(user("staff").roles(role)))
				.andExpect(status().isNoContent)
		}
	}

	@Test
	fun `garage assignment completes claim and customer rating notifies its officer`() {
		val customer = users.save(User(email = "rating-customer@example.com", role = Role.CUSTOMER.code))
		val staff = users.save(User(email = "rating-staff@example.com", role = Role.OFFICER.code))
		val vehicle = vehicles.save(Vehicle(owner = customer, registrationNumber = "RATING-VEHICLE", make = "A", model = "B", year = 2020))
		val policy = policies.save(Policy(policyNumber = "RATING-POLICY", customer = customer, vehicle = vehicle))
		val claim = claims.save(Claim(
			claimNumber = "RATING-CLAIM", customer = customer, vehicle = vehicle,
			policy = policy, status = ClaimStatus.GARAGE_ASSIGNED,
		))
		val garage = garages.save(Garage(code = "GAR-RATING", name = "Workshop", address = "Main", city = "Colombo", contactPhone = "123"))
		val job = jobs.save(RepairJob(
			claim = claim, garage = garage, referenceCode = "RJ-RATING",
			status = RepairJobStatus.ASSIGNED,
		))
		reviewTasks.save(ClaimReviewTask(claim = claim, assignee = staff))
		emailSender.sentMessages.clear()
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		fun auth(actor: User): UsernamePasswordAuthenticationToken {
			val principal = AuthenticatedUser(requireNotNull(actor.id), actor.email, actor.role, actor.fullName)
			return UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		}
		val body = """{"customerServiceRating":5,"repairQualityRating":4,"recommendAgain":true}"""

		mvc.perform(get("/api/v1/claims/${claim.id}").with(authentication(auth(customer))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.canSubmitFeedback").value(true))
			.andExpect(jsonPath("$.summary.progressPercent").value(100))
			.andExpect(jsonPath("$.nextStages").isEmpty)
		mvc.perform(patch("/api/v1/claims/${claim.id}/status").with(authentication(auth(staff)))
			.contentType(MediaType.APPLICATION_JSON).content("""{"status":"IN_REPAIR"}"""))
			.andExpect(status().is4xxClientError)
		assertTrue(service.jobForClaim(requireNotNull(claim.id), customer)!!.canSubmitFeedback)
		mvc.perform(post("/api/v1/claims/${claim.id}/feedback").with(authentication(auth(staff)))
			.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isForbidden)
		assertEquals("GARAGE_WORK_EXTERNAL", assertFailsWith<BusinessRuleException> {
			service.updateJob(requireNotNull(job.id), UpdateRepairJobRequest(status = RepairJobStatus.ACCEPTED), staff)
		}.code)
		assertEquals("GARAGE_WORK_EXTERNAL", assertFailsWith<BusinessRuleException> {
			service.cancelJob(requireNotNull(job.id), "Not needed", staff)
		}.code)
		mvc.perform(post("/api/v1/claims/${claim.id}/feedback").with(authentication(auth(customer)))
			.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isCreated)
		mvc.perform(get("/api/v1/claims/${claim.id}").with(authentication(auth(customer))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.canSubmitFeedback").value(false))
			.andExpect(jsonPath("$.summary.status").value("GARAGE_ASSIGNED"))
		assertFalse(service.jobForClaim(requireNotNull(claim.id), customer)!!.canSubmitFeedback)

		mvc.perform(get("/api/v1/me/notifications").with(authentication(auth(staff))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.unreadCount").value(1))
			.andExpect(jsonPath("$.content[0].notificationType").value("GARAGE_FEEDBACK_RECEIVED"))
			.andExpect(jsonPath("$.content[0].targetUrl").value("/garages/${garage.id}"))
		mvc.perform(get("/api/v1/me/notifications").with(authentication(auth(customer))))
			.andExpect(status().isForbidden)
		val otherOfficer = users.save(User(email = "other-rating-officer@example.com", role = Role.OFFICER.code))
		mvc.perform(get("/api/v1/me/notifications").with(authentication(auth(otherOfficer))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.unreadCount").value(0))

		val notificationId = requireNotNull(
			notifications.findTop20ByRecipientIdOrderByCreatedAtDesc(requireNotNull(staff.id)).single().id,
		)
		mvc.perform(patch("/api/v1/me/notifications/$notificationId/read").with(authentication(auth(staff))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.readAt").isNotEmpty)
		mvc.perform(patch("/api/v1/me/notifications/$notificationId/read").with(authentication(auth(otherOfficer))))
			.andExpect(status().isNotFound)
		mvc.perform(get("/api/v1/me/notifications").with(authentication(auth(staff))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.unreadCount").value(0))
		assertEquals(1, emailSender.sentMessages.size)
		assertEquals("rating-staff@example.com", emailSender.sentMessages.single().allRecipients.single().toString())
		assertEquals("New garage feedback for claim RATING-CLAIM", emailSender.sentMessages.single().subject)

		val uncollectedClaim = claims.save(Claim(
			claimNumber = "RATING-NOT-COLLECTED", customer = customer, vehicle = vehicle,
			policy = policy, status = ClaimStatus.READY_FOR_PICKUP,
		))
		jobs.save(RepairJob(
			claim = uncollectedClaim, garage = garage, referenceCode = "RJ-NOT-COLLECTED",
			status = RepairJobStatus.COMPLETED,
		))
		mvc.perform(get("/api/v1/claims/${uncollectedClaim.id}").with(authentication(auth(customer))))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.canSubmitFeedback").value(false))
	}

	@Test
	fun `legacy settled claims remain eligible for garage feedback`() {
		val customer = users.save(User(email = "legacy-rating-customer@example.com", role = Role.CUSTOMER.code))
		val staff = users.save(User(email = "legacy-rating-officer@example.com", role = Role.OFFICER.code))
		val vehicle = vehicles.save(Vehicle(owner = customer, registrationNumber = "LEGACY-RATING-VEHICLE", make = "A", model = "B", year = 2020))
		val policy = policies.save(Policy(policyNumber = "LEGACY-RATING-POLICY", customer = customer, vehicle = vehicle))
		val claim = claims.save(Claim(
			claimNumber = "LEGACY-RATING-CLAIM", customer = customer, vehicle = vehicle,
			policy = policy, status = ClaimStatus.SETTLED,
		))
		val garage = garages.save(Garage(code = "GAR-LEGACY-RATING", name = "Legacy Workshop", address = "Main", city = "Colombo", contactPhone = "123"))
		jobs.save(RepairJob(
			claim = claim, garage = garage, referenceCode = "RJ-LEGACY-RATING",
			status = RepairJobStatus.DELIVERED,
		))
		reviewTasks.save(ClaimReviewTask(claim = claim, assignee = staff))
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val principal = AuthenticatedUser(requireNotNull(customer.id), customer.email, customer.role, customer.fullName)
		val auth = UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		val body = """{"customerServiceRating":5,"repairQualityRating":4,"recommendAgain":true}"""
		mvc.perform(get("/api/v1/claims/${claim.id}").with(authentication(auth)))
			.andExpect(status().isOk)
			.andExpect(jsonPath("$.canSubmitFeedback").value(true))
		mvc.perform(post("/api/v1/claims/${claim.id}/feedback").with(authentication(auth))
			.contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isCreated)
	}
}

@TestConfiguration
class RecordingEmailConfiguration {
	@Bean
	@Primary
	fun recordingJavaMailSender() = RecordingJavaMailSender()
}

class RecordingJavaMailSender : JavaMailSenderImpl() {
	val sentMessages = mutableListOf<MimeMessage>()

	override fun send(mimeMessage: MimeMessage) {
		sentMessages += mimeMessage
	}
}
