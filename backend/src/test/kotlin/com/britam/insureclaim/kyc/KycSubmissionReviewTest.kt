package com.britam.insureclaim.kyc

import com.britam.insureclaim.claim.ClaimRepository
import com.britam.insureclaim.claim.ClaimService
import com.britam.insureclaim.common.ConflictException
import com.britam.insureclaim.common.ForbiddenException
import com.britam.insureclaim.role.Role
import com.britam.insureclaim.security.AuthenticatedUser
import com.britam.insureclaim.storage.LocalFileStorageService
import com.britam.insureclaim.storage.StoredFile
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserAccountService
import com.britam.insureclaim.user.UserRepository
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertFailsWith
import jakarta.persistence.EntityManagerFactory
import org.hibernate.SessionFactory
import org.mockito.Mockito
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.mock.web.MockMultipartFile
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.context.WebApplicationContext

@SpringBootTest(properties = [
	"spring.datasource.url=jdbc:h2:mem:kyc-review;DB_CLOSE_DELAY=-1;NON_KEYWORDS=YEAR",
	"spring.datasource.username=sa",
	"spring.datasource.password=",
	"spring.datasource.driver-class-name=org.h2.Driver",
	"spring.jpa.hibernate.ddl-auto=create-drop",
	"spring.jpa.properties.hibernate.generate_statistics=true",
	"spring.flyway.enabled=false",
	"insureclaim.seed.enabled=false",
])
@Transactional
class KycSubmissionReviewTest(
	@Autowired private val users: UserRepository,
	@Autowired private val verifications: KycVerificationRepository,
	@Autowired private val claims: ClaimRepository,
	@Autowired private val claimService: ClaimService,
	@Autowired private val accounts: UserAccountService,
	@Autowired private val context: WebApplicationContext,
	@Autowired private val entityManagerFactory: EntityManagerFactory,
) {
	@Test
	fun `pending snapshot uses one query across equal-count queue changes`() {
		val records = (0..100).map { index ->
			val customer = users.save(User(email = "snapshot-$index@example.com", fullName = "Customer $index", role = Role.CUSTOMER.code))
			verifications.save(KycVerification(user = customer, documentNumber = "ID-$index", fullNameOnDoc = customer.fullName))
		}
		verifications.flush()
		val (service, _) = serviceFor(records.first().user)
		val statistics = entityManagerFactory.unwrap(SessionFactory::class.java).statistics
		statistics.clear()
		val before = service.pendingQueueSnapshot()
		assertEquals(1L, statistics.queryExecutionCount)
		assertEquals(records.map { requireNotNull(it.id) }.toSet(), before.map { it.id }.toSet())

		records.first().status = KycStatus.REJECTED
		val customer = users.save(User(email = "snapshot-new@example.com", fullName = "New customer", role = Role.CUSTOMER.code))
		val added = verifications.save(KycVerification(user = customer, documentNumber = "ID-NEW", fullNameOnDoc = customer.fullName))
		verifications.flush()
		statistics.clear()
		val after = service.pendingQueueSnapshot()
		assertEquals(1L, statistics.queryExecutionCount)
		assertEquals(before.size, after.size)
		assertEquals(before.map { it.id }.toSet() - requireNotNull(records.first().id) + requireNotNull(added.id), after.map { it.id }.toSet())
	}

	@Test
	fun `national id numbers are not screened against a format`() {
		val verification = KycVerification(documentType = KycDocumentType.NIC)
		for (number in listOf("AB123", "123AB", "ABCDEFGH", "123456789012", "AB-123", "AB 123")) {
			verification.documentNumber = number
			assertFalse(verification.hasInvalidKnownNumberFormat(), number)
		}
	}

	@Test
	fun `legacy pending format flags are rescreened without changing staff decisions`() {
		val customer = customer().apply { nic = "AB123" }
		val (service, _) = serviceFor(customer)
		val oldWarning = "The national identity card number is not a valid format"
		val verification = verifications.save(KycVerification(
			user = customer, documentType = KycDocumentType.NIC, documentNumber = "AB-123",
			fullNameOnDoc = "Customer", dateOfBirth = LocalDate.now().minusYears(30),
			status = KycStatus.PENDING, failureReason = oldWarning,
		))
		val id = requireNotNull(verification.id)
		val userId = requireNotNull(customer.id)

		assertNull(service.latest(userId)?.failureReason)
		assertNull(service.history(userId).single().failureReason)
		assertNull(service.getOwn(userId, id).failureReason)
		assertNull(service.queue(null, 0, 20).content.single().failureReason)
		assertNull(service.getOwn(userId, id).confidenceScore)
		assertEquals(oldWarning, verification.failureReason)

		verification.dateOfBirth = LocalDate.now().minusYears(10)
		assertEquals("The policyholder must be at least 18 years old", service.getOwn(userId, id).failureReason)
		verification.dateOfBirth = LocalDate.now().minusYears(30)
		verification.fullNameOnDoc = "Different Name"
		assertEquals("Document name 'Different Name' does not match the account holder", service.getOwn(userId, id).failureReason)
		verification.status = KycStatus.REJECTED
		assertEquals(oldWarning, service.getOwn(userId, id).failureReason)
	}

	@Test
	fun `screening flags remain pending until staff reject`() {
		val customer = customer()
		val (service, image) = serviceFor(customer)
		val submitted = service.submit(
			requireNotNull(customer.id),
			KycSubmissionRequest(KycDocumentType.NIC, "invalid", "Document Name", LocalDate.now().minusYears(10)),
			image, null, null,
		)

		assertEquals(KycStatus.PENDING, submitted.status)
		assertEquals("The policyholder must be at least 18 years old", submitted.failureReason)
		assertNotNull(submitted.failureReason)
		assertFalse(submitted.resubmissionAllowed)
		assertNull(submitted.verifiedAt)
		assertEquals(submitted.id, service.queue(null, 0, 20).content.single().id)
		assertEquals("Customer", service.queue(null, 0, 20).content.single().customerName)
		assertEquals("Document Name", submitted.fullNameOnDocument)
		assertEquals(1L, service.queue(null, 0, 1).totalElements)
		assertEquals(KycStatus.PENDING, service.latest(requireNotNull(customer.id))?.status)

		val reviewer = staff()
		service.startReview(submitted.id, reviewer)
		val rejected = service.decide(submitted.id, reviewer, false, "Invalid document", true)
		assertEquals(KycStatus.REJECTED, rejected.status)
		assertEquals("Invalid document", rejected.failureReason)
		assertEquals(0L, service.queue(null, 0, 20).totalElements)
		assertFailsWith<ConflictException> { service.decide(submitted.id, reviewer, true, null, false) }

		val resubmitted = service.submit(
			requireNotNull(customer.id),
			KycSubmissionRequest(KycDocumentType.NIC, "123456789V", "Customer", LocalDate.now().minusYears(30)),
			image, null, null,
		)
		assertEquals(submitted.id, resubmitted.id)
		assertEquals(resubmitted.id, service.queue(null, 0, 20).content.single().id)
		assertEquals(1L, service.queue(null, 0, 1).totalElements)
		assertNull(service.pendingQueueSnapshot().single().assigneeId)
	}

	@Test
	fun `valid submissions remain pending until staff approve`() {
		val customer = customer()
		val (service, image) = serviceFor(customer)
		val submitted = service.submit(
			requireNotNull(customer.id),
			KycSubmissionRequest(KycDocumentType.NIC, "id-123", "Customer", LocalDate.now().minusYears(30)),
			image, null, null,
		)

		assertEquals(KycStatus.PENDING, submitted.status)
		assertNull(submitted.failureReason)
		assertEquals("ID-123", verifications.findById(submitted.id).orElseThrow().documentNumber)
		assertNull(submitted.confidenceScore)
		assertFalse(submitted.stillValid)
		assertNull(submitted.expiresAt)
		assertEquals(submitted.id, service.queue(null, 0, 20).content.single().id)

		val reviewer = staff()
		service.startReview(submitted.id, reviewer)
		val approved = service.decide(submitted.id, reviewer, true, null, false)
		assertEquals(KycStatus.VERIFIED, approved.status)
		assertNotNull(approved.expiresAt)
		assertEquals(0L, service.queue(null, 0, 20).totalElements)
	}

	@Test
	fun `full document number is available only to staff for pending review`() {
		val customer = customer()
		val reviewer = staff()
		val (service, image) = serviceFor(customer)
		val submitted = service.submit(
			requireNotNull(customer.id),
			KycSubmissionRequest(KycDocumentType.NIC, "123456789V", "Customer", LocalDate.now().minusYears(30)),
			image, null, null,
		)
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		val staffPrincipal = AuthenticatedUser(requireNotNull(reviewer.id), reviewer.email, reviewer.role, reviewer.fullName)
		val customerPrincipal = AuthenticatedUser(requireNotNull(customer.id), customer.email, customer.role, customer.fullName)
		val reviewUrl = "/api/v1/admin/kyc/verifications/${submitted.id}/document-number"

		mvc.perform(get(reviewUrl).with(user(staffPrincipal)))
			.andExpect(status().isOk)
			.andExpect(header().string("Cache-Control", containsString("no-store")))
			.andExpect(content().json("""{"documentNumber":"123456789V"}"""))
		mvc.perform(get(reviewUrl).with(user(customerPrincipal)))
			.andExpect(status().isForbidden)
		mvc.perform(get("/api/v1/kyc/verifications/${submitted.id}").with(user(customerPrincipal)))
			.andExpect(status().isOk)
			.andExpect(content().string(containsString("******789V")))
			.andExpect(content().string(not(containsString("123456789V"))))
		mvc.perform(get("/api/v1/admin/kyc/verifications").with(user(staffPrincipal)))
			.andExpect(status().isOk)
			.andExpect(content().string(not(containsString("123456789V"))))
		mvc.perform(get("/api/v1/admin/kyc/verifications/pending-snapshot").with(user(staffPrincipal)))
			.andExpect(status().isOk)
			.andExpect(header().string("Cache-Control", containsString("no-store")))
			.andExpect(content().string(not(containsString("123456789V"))))
		mvc.perform(get("/api/v1/admin/kyc/verifications/pending-snapshot").with(user(customerPrincipal)))
			.andExpect(status().isForbidden)
		assertFailsWith<ForbiddenException> { service.reviewDocumentNumber(submitted.id, customer) }

		service.startReview(submitted.id, reviewer)
		service.decide(submitted.id, reviewer, false, "Cannot verify", true)
		mvc.perform(get(reviewUrl).with(user(staffPrincipal)))
			.andExpect(status().isConflict)
	}

	@Test
	fun `opening review assigns first reviewer and prevents others from deciding`() {
		val customer = customer()
		val reviewer = staff()
		val other = users.save(User(email = "other-kyc@example.com", fullName = "Other", role = Role.MANAGER.code))
		val agent = users.save(User(email = "agent-kyc@example.com", fullName = "Agent", role = Role.AGENT.code))
		val (service, image) = serviceFor(customer)
		val submitted = service.submit(
			requireNotNull(customer.id),
			KycSubmissionRequest(KycDocumentType.NIC, "id-123", "Customer"),
			image, null, null,
		)
		assertFailsWith<ForbiddenException> { service.startReview(submitted.id, agent) }
		assertFailsWith<ForbiddenException> { service.decide(submitted.id, reviewer, true, null, false) }
		assertEquals(true, service.startReview(submitted.id, reviewer).canReview)
		assertEquals(false, service.startReview(submitted.id, other).canReview)
		assertEquals(reviewer.id, service.pendingQueueSnapshot().single().assigneeId)
		assertEquals(reviewer.fullName, service.pendingQueueSnapshot().single().assigneeName)
		assertFailsWith<ForbiddenException> { service.decide(submitted.id, other, true, null, false) }
		assertFailsWith<ForbiddenException> { service.decide(submitted.id, agent, true, null, false) }
		assertEquals(KycStatus.VERIFIED, service.decide(submitted.id, reviewer, true, null, false).status)
	}

	@Test
	fun `review endpoints retain the first assignment and enforce reviewer roles`() {
		val customer = customer()
		val reviewer = staff()
		val other = users.save(User(email = "other-kyc@example.com", fullName = "Other", role = Role.MANAGER.code))
		val agent = users.save(User(email = "agent-kyc@example.com", fullName = "Agent", role = Role.AGENT.code))
		val verification = verifications.save(KycVerification(user = customer, documentNumber = "ID-123", fullNameOnDoc = customer.fullName))
		val url = "/api/v1/admin/kyc/verifications/${verification.id}"
		val mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
		fun principal(user: User) = AuthenticatedUser(requireNotNull(user.id), user.email, user.role, user.fullName)

		mvc.perform(post("$url/review").with(user(principal(agent)))).andExpect(status().isForbidden)
		mvc.perform(post("$url/review").with(user(principal(customer)))).andExpect(status().isForbidden)
		mvc.perform(post("$url/review").with(user(principal(reviewer))))
			.andExpect(status().isOk).andExpect(jsonPath("$.canReview").value(true))
			.andExpect(jsonPath("$.assigneeId").value(requireNotNull(reviewer.id)))
		mvc.perform(post("$url/review").with(user(principal(other))))
			.andExpect(status().isOk).andExpect(jsonPath("$.canReview").value(false))
			.andExpect(jsonPath("$.assigneeId").value(requireNotNull(reviewer.id)))
		mvc.perform(post("$url/approve").with(user(principal(other)))).andExpect(status().isForbidden)
		mvc.perform(post("$url/approve").with(user(principal(agent)))).andExpect(status().isForbidden)
		mvc.perform(post("$url/approve").with(user(principal(reviewer)))).andExpect(status().isOk)
	}

	private fun customer() =
		users.save(User(email = "kyc-customer@example.com", fullName = "Customer", role = Role.CUSTOMER.code))

	private fun staff() =
		users.save(User(email = "kyc-staff@example.com", fullName = "Staff", role = Role.OFFICER.code))

	private fun serviceFor(customer: User): Pair<KycService, MockMultipartFile> {
		val storage = Mockito.mock(LocalFileStorageService::class.java)
		val image = MockMultipartFile("frontImage", "front.png", "image/png", byteArrayOf(1))
		Mockito.`when`(storage.store(image, KycService.STORAGE_NAMESPACE, requireNotNull(customer.id)))
			.thenReturn(StoredFile("kyc/front.png", "front.png", "image/png", 1, "checksum"))
		return KycService(verifications, claims, claimService, accounts, storage) to image
	}
}
