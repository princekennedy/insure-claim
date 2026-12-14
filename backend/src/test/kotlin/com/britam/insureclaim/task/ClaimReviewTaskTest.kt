package com.britam.insureclaim.task

import com.britam.insureclaim.claim.Claim
import com.britam.insureclaim.claim.ClaimController
import com.britam.insureclaim.claim.ClaimDocumentType
import com.britam.insureclaim.claim.ClaimRepository
import com.britam.insureclaim.claim.ClaimService
import com.britam.insureclaim.claim.ClaimStatus
import com.britam.insureclaim.claim.ClaimStatusEvent
import com.britam.insureclaim.claim.ClaimStatusEventRepository
import com.britam.insureclaim.claim.CustomerClaimActivityController
import com.britam.insureclaim.claim.FileClaimRequest
import com.britam.insureclaim.claim.IncidentType
import com.britam.insureclaim.claim.UpdateClaimStatusRequest
import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.common.BadRequestException
import com.britam.insureclaim.common.ConflictException
import com.britam.insureclaim.common.ForbiddenException
import com.britam.insureclaim.common.GlobalExceptionHandler
import com.britam.insureclaim.garage.Garage
import com.britam.insureclaim.garage.GarageRepository
import com.britam.insureclaim.garage.RepairJob
import com.britam.insureclaim.garage.RepairJobRepository
import com.britam.insureclaim.garage.RepairJobStatus
import com.britam.insureclaim.policy.Policy
import com.britam.insureclaim.policy.PolicyRepository
import com.britam.insureclaim.role.Role
import com.britam.insureclaim.security.AuthenticatedUser
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserAccountService
import com.britam.insureclaim.user.UserRepository
import com.britam.insureclaim.vehicle.Vehicle
import com.britam.insureclaim.vehicle.VehicleRepository
import java.math.BigDecimal
import java.time.LocalDate
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.mock.web.MockMultipartFile
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.test.annotation.DirtiesContext
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional

@SpringBootTest(properties = [
	"spring.datasource.url=jdbc:h2:mem:claim-tasks;DB_CLOSE_DELAY=-1;NON_KEYWORDS=YEAR",
	"spring.datasource.username=sa",
	"spring.datasource.password=",
	"spring.datasource.driver-class-name=org.h2.Driver",
	"spring.jpa.hibernate.ddl-auto=create-drop",
	"spring.flyway.enabled=false",
	"insureclaim.seed.enabled=false",
])
@Transactional
class ClaimReviewTaskTest(
	@Autowired private val users: UserRepository,
	@Autowired private val vehicles: VehicleRepository,
	@Autowired private val policies: PolicyRepository,
	@Autowired private val claims: ClaimRepository,
	@Autowired private val claimService: ClaimService,
	@Autowired private val garages: GarageRepository,
	@Autowired private val repairJobs: RepairJobRepository,
	@Autowired private val accountService: UserAccountService,
	@Autowired private val claimController: ClaimController,
	@Autowired private val statusEvents: ClaimStatusEventRepository,
	@Autowired private val activityController: CustomerClaimActivityController,
	@Autowired private val tasks: ClaimReviewTaskRepository,
	@Autowired private val assignments: ClaimReviewTaskAssignmentRepository,
	@Autowired private val service: ClaimReviewTaskService,
	@Autowired private val controller: ClaimReviewTaskController,
) {
	@Test
	fun `customer accepted claims include approved and later statuses only`() {
		val claim = reviewTask().claim
		val customerId = requireNotNull(claim.customer.id)
		assertEquals(0L, accountService.customerSummary(customerId).acceptedClaims)

		val statuses = listOf(
			ClaimStatus.APPROVED, ClaimStatus.GARAGE_ASSIGNED, ClaimStatus.IN_REPAIR,
			ClaimStatus.READY_FOR_PICKUP, ClaimStatus.SETTLED, ClaimStatus.CLOSED,
			ClaimStatus.REJECTED, ClaimStatus.WITHDRAWN, ClaimStatus.UNDER_REVIEW,
		)
		statuses.forEachIndexed { index, status ->
			claims.save(Claim(
				claimNumber = "ACCEPTED-$index", customer = claim.customer, vehicle = claim.vehicle, policy = claim.policy,
				status = status,
			))
		}
		val other = user("accepted-other", Role.CUSTOMER.code)
		claims.save(Claim(
			claimNumber = "ACCEPTED-OTHER", customer = other, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.APPROVED,
		))
		claims.flush()
		assertEquals(6L, accountService.customerSummary(customerId).acceptedClaims)

		val officer = user("accepted-officer", Role.OFFICER.code)
		val principal = AuthenticatedUser(requireNotNull(officer.id), officer.email, officer.role, officer.fullName)
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(claimController).setControllerAdvice(GlobalExceptionHandler()).build()
			mvc.perform(get("/api/v1/claims")
				.param("status", "APPROVED", "GARAGE_ASSIGNED", "IN_REPAIR", "READY_FOR_PICKUP", "SETTLED", "CLOSED")
				.param("size", "1"))
				.andExpect(status().isOk)
				.andExpect(jsonPath("$.totalElements").value(7))
				.andExpect(jsonPath("$.content.length()").value(1))
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `customer contribution estimates ten percent of approved amounts for their eligible claims`() {
		val claim = reviewTask().claim
		val customerId = requireNotNull(claim.customer.id)
		assertEquals(0, accountService.customerSummary(customerId).totalApprovedAmount.compareTo(BigDecimal.ZERO))
		assertEquals(BigDecimal("0.00"), accountService.customerSummary(customerId).estimatedContribution)

		claim.status = ClaimStatus.APPROVED
		claim.estimatedAmount = BigDecimal("250.00")
		claim.approvedAmount = BigDecimal("930000.00")
		claims.flush()
		val summary = accountService.customerSummary(customerId)
		assertEquals(0, summary.totalClaimedAmount.compareTo(BigDecimal("250.00")))
		assertEquals(0, summary.totalApprovedAmount.compareTo(BigDecimal("930000.00")))
		assertEquals(BigDecimal("93000.00"), summary.estimatedContribution)

		claim.approvedAmount = BigDecimal("100.05")
		claims.save(Claim(
			claimNumber = "CONTRIBUTION-ASSIGNED", customer = claim.customer, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.GARAGE_ASSIGNED, approvedAmount = BigDecimal("50.00"),
		))
		claims.save(Claim(
			claimNumber = "CONTRIBUTION-REJECTED", customer = claim.customer, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.REJECTED, approvedAmount = BigDecimal("999.00"),
		))
		val other = user("contribution-other", Role.CUSTOMER.code)
		claims.save(Claim(
			claimNumber = "CONTRIBUTION-OTHER", customer = other, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.APPROVED, approvedAmount = BigDecimal("999.00"),
		))
		claims.flush()

		val finalSummary = accountService.customerSummary(customerId)
		assertEquals(0, finalSummary.totalApprovedAmount.compareTo(BigDecimal("150.05")))
		assertEquals(BigDecimal("15.01"), finalSummary.estimatedContribution)
	}

	@Test
	fun `staff dashboard summarizes all claims and rejects customer access`() {
		val officer = user("dashboard-officer", Role.OFFICER.code)
		val empty = claimService.dashboardSummary(officer)
		assertEquals(0L, empty.totalClaims)
		assertEquals(0, empty.totalClaimedAmount.compareTo(BigDecimal.ZERO))
		assertEquals(0, empty.totalAgreedRepairAmount.compareTo(BigDecimal.ZERO))

		val claim = reviewTask().claim
		claim.estimatedAmount = BigDecimal("100.00")
		val other = user("dashboard-other", Role.CUSTOMER.code)
		claims.save(Claim(
			claimNumber = "DASHBOARD-SETTLED", customer = other, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.SETTLED, estimatedAmount = BigDecimal("200.00"), approvedAmount = BigDecimal("150.00"),
		))
		claims.save(Claim(
			claimNumber = "DASHBOARD-REJECTED", customer = other, vehicle = claim.vehicle, policy = claim.policy,
			status = ClaimStatus.REJECTED, approvedAmount = BigDecimal("90.00"),
		))
		claims.flush()
		assertFailsWith<ForbiddenException> { claimService.dashboardSummary(other) }
		val principal = AuthenticatedUser(requireNotNull(officer.id), officer.email, officer.role, officer.fullName)
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(claimController).setControllerAdvice(GlobalExceptionHandler()).build()
			mvc.perform(get("/api/v1/claims/summary"))
				.andExpect(status().isOk)
				.andExpect(jsonPath("$.totalClaims").value(3))
				.andExpect(jsonPath("$.openClaims").value(2))
				.andExpect(jsonPath("$.settledClaims").value(1))
				.andExpect(jsonPath("$.rejectedClaims").value(1))
				.andExpect(jsonPath("$.totalClaimedAmount").value(300))
				.andExpect(jsonPath("$.totalSettledAmount").value(150))
				.andExpect(jsonPath("$.totalAgreedRepairAmount").value(0))
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `staff dashboard sums agreed amounts for non-cancelled repair jobs`() {
		val officer = user("agreed-officer", Role.OFFICER.code)
		val initialClaim = reviewTask().claim
		val garage = garages.save(Garage(code = "AGREED", name = "Agreed Garage", address = "Road", city = "City", contactPhone = "123"))
		fun addJob(index: Int, status: RepairJobStatus, amount: String?) {
			val claim = if (index == 0) initialClaim else claims.save(Claim(
				claimNumber = "AGREED-$index", customer = initialClaim.customer,
				vehicle = initialClaim.vehicle, policy = initialClaim.policy,
			))
			repairJobs.save(RepairJob(
				claim = claim, garage = garage, referenceCode = "AGREED-$index",
				status = status, approvedAmount = amount?.let(::BigDecimal),
			))
			repairJobs.flush()
		}

		addJob(0, RepairJobStatus.ASSIGNED, "100.25")
		assertEquals(0, claimService.dashboardSummary(officer).totalAgreedRepairAmount.compareTo(BigDecimal("100.25")))
		addJob(1, RepairJobStatus.DELIVERED, "50.50")
		addJob(2, RepairJobStatus.CANCELLED, "999.00")
		addJob(3, RepairJobStatus.IN_REPAIR, null)
		assertEquals(0, claimService.dashboardSummary(officer).totalAgreedRepairAmount.compareTo(BigDecimal("150.75")))
	}

	@Test
	fun `recent claim activity is scoped to the signed in customer and excludes internal events`() {
		val claim = reviewTask().claim
		val other = user("other-customer", Role.CUSTOMER.code)
		val otherClaim = claims.save(Claim(
			claimNumber = "OTHER-CLAIM", customer = other, vehicle = claim.vehicle, policy = claim.policy,
		))
		val base = Instant.parse("2026-01-01T00:00:00Z")
		for (index in 0..6) {
			statusEvents.save(ClaimStatusEvent(claim = claim, toStatus = ClaimStatus.UNDER_REVIEW, occurredAt = base.plusSeconds(index.toLong())))
		}
		statusEvents.save(ClaimStatusEvent(claim = claim, visibleToCustomer = false, occurredAt = base.plusSeconds(20)))
		statusEvents.save(ClaimStatusEvent(claim = otherClaim, occurredAt = base.plusSeconds(30)))
		val customer = claim.customer
		val principal = AuthenticatedUser(requireNotNull(customer.id), customer.email, customer.role, customer.fullName)
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(activityController).setControllerAdvice(GlobalExceptionHandler()).build()
			mvc.perform(get("/api/v1/claims/recent-activity"))
				.andExpect(status().isOk)
				.andExpect(jsonPath("$.length()").value(5))
				.andExpect(jsonPath("$[0].claimNumber").value("TASK-CLAIM"))
				.andExpect(jsonPath("$[0].statusLabel").value("Under review"))
				.andExpect(jsonPath("$[0].occurredAt").value("2026-01-01T00:00:06Z"))
				.andExpect(jsonPath("$[4].occurredAt").value("2026-01-01T00:00:02Z"))
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `opening a task starts submitted claim review once and leaves other statuses unchanged`() {
		val task = reviewTask()
		val officer = user("reviewer", Role.OFFICER.code)
		val taskId = requireNotNull(task.id)
		val claimId = requireNotNull(task.claim.id)

		assertEquals(ClaimStatus.SUBMITTED, claimService.findAccessible(claimId, officer).status)
		val opened = service.open(taskId, claimId, officer)
		assertEquals(ClaimStatus.UNDER_REVIEW, opened.summary.status)
		assertEquals(officer.id, service.list(officer).single().assigneeId)
		assertEquals(officer.fullName, service.list(officer).single().assigneeName)
		assertEquals(1, opened.timeline.count { it.toStatus == ClaimStatus.UNDER_REVIEW })
		val reopened = service.open(taskId, claimId, officer)
		assertEquals(ClaimStatus.UNDER_REVIEW, reopened.summary.status)
		assertEquals(1, reopened.timeline.count { it.toStatus == ClaimStatus.UNDER_REVIEW })

		for (status in listOf(ClaimStatus.KYC_PENDING, ClaimStatus.FRAUD_CHECK, ClaimStatus.APPROVED)) {
			task.claim.status = status
			claims.saveAndFlush(task.claim)
			assertEquals(status, service.open(taskId, claimId, officer).summary.status)
		}
		assertFailsWith<ForbiddenException> { service.open(taskId, claimId + 1, officer) }
		assertFailsWith<ForbiddenException> { service.open(taskId, claimId, task.claim.customer) }
	}

	@Test
	fun `another reviewer can view an assigned claim but cannot change its status or evidence`() {
		val task = reviewTask()
		val first = user("first-reviewer", Role.OFFICER.code)
		val second = user("second-reviewer", Role.OFFICER.code)
		val taskId = requireNotNull(task.id)
		val claimId = requireNotNull(task.claim.id)

		service.open(taskId, claimId, first)
		val viewed = service.open(taskId, claimId, second)
		assertEquals(first.fullName, viewed.reviewAssignedTo)
		assertEquals(emptyList(), viewed.nextStages)
		assertEquals(first.id, service.list(second).single().assigneeId)
		assertEquals(1, assignments.count())
		assertFailsWith<ForbiddenException> {
			claimService.transition(task.claim, ClaimStatus.REJECTED, UpdateClaimStatusRequest(status = ClaimStatus.REJECTED), second)
		}
		assertFailsWith<ForbiddenException> {
			claimService.addDocument(task.claim, MockMultipartFile("file", "evidence.pdf", "application/pdf", byteArrayOf(1)), ClaimDocumentType.OTHER, second)
		}
	}

	@Test
	fun `opening a task endpoint starts review and returns claim details`() {
		val task = reviewTask()
		val officer = user("endpoint-officer", Role.OFFICER.code)
		val principal = AuthenticatedUser(requireNotNull(officer.id), officer.email, officer.role, "Officer")
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(GlobalExceptionHandler()).build()
			mvc.perform(post("/api/v1/tasks/${task.id}/open")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""{"claimId":${task.claim.id}}"""))
				.andExpect(status().isOk)
				.andExpect(jsonPath("$.summary.id").value(requireNotNull(task.claim.id)))
				.andExpect(jsonPath("$.summary.status").value("UNDER_REVIEW"))
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `administrators can view tasks but cannot assign other users`() {
		val task = reviewTask()
		val officer = user("officer", Role.OFFICER.code)
		for (role in listOf(Role.ADMIN.code, Role.INSURER_ADMIN.code)) {
			val admin = user(role, role)
			val principal = AuthenticatedUser(requireNotNull(admin.id), admin.email, admin.role, "Admin")
			SecurityContextHolder.getContext().authentication =
				UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
			try {
				assertEquals(task.claim.id, controller.list().single().claimId)
				assertFailsWith<ForbiddenException> { controller.officers() }
				assertFailsWith<ForbiddenException> {
					controller.assign(requireNotNull(task.id), AssignTaskRequest(requireNotNull(officer.id)))
				}
			} finally {
				SecurityContextHolder.clearContext()
			}
		}
	}

	@Test
	fun `eligible reviewers can assign themselves without starting claim review`() {
		val task = reviewTask()
		val id = requireNotNull(task.id)
		val manager = user("self-manager", Role.MANAGER.code)
		val admin = user("self-admin", Role.ADMIN.code)
		assertEquals(manager.id, service.claim(id, manager).assigneeId)
		assertEquals(ClaimStatus.SUBMITTED, task.claim.status)
		assertFailsWith<ConflictException> { service.claim(id, admin) }
		assertFailsWith<ForbiddenException> { service.claim(id, task.claim.customer) }
	}

	@Test
	fun `conditional assignment endpoint does not overwrite a task claimed in the meantime`() {
		val task = reviewTask()
		val first = user("conditional-first", Role.OFFICER.code)
		val second = user("conditional-second", Role.OFFICER.code)
		val manager = user("conditional-manager", Role.MANAGER.code)
		service.claim(requireNotNull(task.id), first)
		val principal = AuthenticatedUser(requireNotNull(manager.id), manager.email, manager.role, manager.fullName)
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(GlobalExceptionHandler()).build()
			mvc.perform(put("/api/v1/tasks/${task.id}/assignment")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""{"officerId":${second.id},"onlyIfUnassigned":true}"""))
				.andExpect(status().isConflict)
				.andExpect(jsonPath("$.code").value("TASK_ALREADY_ASSIGNED"))
			assertEquals(first.id, service.list(manager).single().assigneeId)
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `submitting a claim creates an unassigned task including when KYC is pending`() {
		val customer = user("customer", Role.CUSTOMER.code)
		val vehicle = vehicleAndPolicy(customer)
		val claim = claimService.fileClaim(customer, FileClaimRequest(
			vehicleId = requireNotNull(vehicle.id), incidentType = IncidentType.GLASS,
			incidentDate = LocalDate.now(), description = "Vehicle window was damaged",
			requiresKyc = true, reportedByPolice = true,
		), MockMultipartFile("policeReport", "report.pdf", "application/pdf", "report".toByteArray()))
		val officer = user("officer", Role.OFFICER.code)
		val task = service.list(officer).single()
		assertEquals(ClaimStatus.KYC_PENDING, claim.status)
		assertEquals(claim.id, task.claimId)
		assertEquals(ClaimDocumentType.POLICE_REPORT, claim.documents.single().documentType)
		assertEquals(true, claim.reportedByPolice)
		assertNull(task.assigneeId)
	}

	@Test
	fun `multipart claim submission requires and stores the report`() {
		val customer = user("customer", Role.CUSTOMER.code)
		val vehicle = vehicleAndPolicy(customer)
		val principal = AuthenticatedUser(requireNotNull(customer.id), customer.email, customer.role, "Customer")
		SecurityContextHolder.getContext().authentication =
			UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		try {
			val mvc = MockMvcBuilders.standaloneSetup(claimController).build()
			fun details() = MockMultipartFile(
				"claim", "claim.json", "application/json",
				"""{"vehicleId":${vehicle.id},"incidentType":"GLASS","incidentDate":"${LocalDate.now()}","description":"Vehicle window was damaged"}""".toByteArray(),
			)
			mvc.perform(multipart("/api/v1/claims").file(details()))
				.andExpect(status().isBadRequest)
			mvc.perform(multipart("/api/v1/claims").file(details()).file(
				MockMultipartFile("policeReport", "report.pdf", "application/pdf", "report".toByteArray()),
			)).andExpect(status().isCreated)
			assertEquals(ClaimDocumentType.POLICE_REPORT, claims.findAll().single().documents.single().documentType)
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `claim document endpoint returns evidence only for accessible claims`() {
		val task = reviewTask()
		val owner = task.claim.customer
		val bytes = "%PDF-test".toByteArray()
		val document = claimService.addDocument(
			task.claim, MockMultipartFile("file", "report.pdf", "application/pdf", bytes),
			ClaimDocumentType.POLICE_REPORT, owner,
		)
		val claimId = requireNotNull(task.claim.id)
		val documentId = requireNotNull(document.id)
		val otherClaim = claims.save(Claim(
			claimNumber = "OTHER-CLAIM", customer = owner, vehicle = task.claim.vehicle,
			policy = task.claim.policy, status = ClaimStatus.SUBMITTED,
		))
		val mvc = MockMvcBuilders.standaloneSetup(claimController).setControllerAdvice(GlobalExceptionHandler()).build()
		fun signIn(user: User) {
			val principal = AuthenticatedUser(requireNotNull(user.id), user.email, user.role, "User")
			SecurityContextHolder.getContext().authentication =
				UsernamePasswordAuthenticationToken(principal, null, principal.authorities)
		}
		try {
			signIn(owner)
			mvc.perform(get("/api/v1/claims/$claimId/documents/$documentId"))
				.andExpect(status().isOk)
				.andExpect(content().contentType("application/pdf"))
				.andExpect(header().string("Content-Disposition", "inline; filename=\"report.pdf\""))
				.andExpect(header().string("Cache-Control", "no-store"))
				.andExpect(content().bytes(bytes))
			mvc.perform(get("/api/v1/claims/${otherClaim.id}/documents/$documentId"))
				.andExpect(status().isForbidden)
			signIn(user("other-document-owner", Role.CUSTOMER.code))
			mvc.perform(get("/api/v1/claims/$claimId/documents/$documentId"))
				.andExpect(status().isForbidden)
		} finally {
			SecurityContextHolder.clearContext()
		}
	}

	@Test
	fun `claim submission rejects empty and non PDF reports`() {
		val customer = user("customer", Role.CUSTOMER.code)
		val request = FileClaimRequest(
			vehicleId = 1, incidentType = IncidentType.GLASS,
			incidentDate = LocalDate.now(), description = "Vehicle window was damaged",
		)
		for (report in listOf(
			MockMultipartFile("policeReport", "report.pdf", "application/pdf", byteArrayOf()),
			MockMultipartFile("policeReport", "report.jpg", "image/jpeg", "image".toByteArray()),
		)) {
			assertFailsWith<BusinessRuleException> { claimService.fileClaim(customer, request, report) }
		}
		assertEquals(0, claims.count())
	}

	@Test
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	@DirtiesContext(methodMode = DirtiesContext.MethodMode.AFTER_METHOD)
	fun `a failed report upload rolls back the claim`() {
		val customer = user("upload-failure", Role.CUSTOMER.code)
		val vehicle = vehicleAndPolicy(customer)
		val request = FileClaimRequest(
			vehicleId = requireNotNull(vehicle.id), incidentType = IncidentType.GLASS,
			incidentDate = LocalDate.now(), description = "Vehicle window was damaged",
		)
		val report = MockMultipartFile("policeReport", "report.pdf", "application/pdf", ByteArray(10 * 1024 * 1024 + 1))
		val before = claims.count()
		assertFailsWith<BadRequestException> { claimService.fileClaim(customer, request, report) }
		assertEquals(before, claims.count())
	}

	@Test
	fun `submitting an existing draft creates a review task`() {
		val customer = user("customer", Role.CUSTOMER.code)
		val vehicle = vehicleAndPolicy(customer)
		val claim = claims.save(Claim(
			claimNumber = "DRAFT-CLAIM", customer = customer, vehicle = vehicle, policy = policies.findAll().single(),
			status = ClaimStatus.DRAFT,
		))
		claimService.transition(claim, ClaimStatus.SUBMITTED, UpdateClaimStatusRequest(status = ClaimStatus.SUBMITTED), customer)
		val officer = user("officer", Role.OFFICER.code)
		assertEquals(claim.id, service.list(officer).single().claimId)
	}

	@Test
	fun `officers claim only unassigned tasks and managers can reassign with history`() {
		val task = reviewTask()
		val first = user("first", Role.OFFICER.code)
		val second = user("second", Role.OFFICER.code)
		val manager = user("manager", Role.MANAGER.code)
		val id = requireNotNull(task.id)

		assertEquals(first.id, service.claim(id, first).assigneeId)
		assertFailsWith<ConflictException> { service.claim(id, second) }
		assertFailsWith<ForbiddenException> { service.assign(id, requireNotNull(second.id), first) }
		assertFailsWith<ConflictException> { service.assign(id, requireNotNull(second.id), manager, onlyIfUnassigned = true) }
		assertEquals(first.id, service.list(manager).single().assigneeId)
		assertEquals(second.id, service.assign(id, requireNotNull(second.id), manager).assigneeId)
		assertEquals(2, assignments.count())
		assertFailsWith<BusinessRuleException> { service.assign(id, requireNotNull(manager.id), manager) }
	}

	@Test
	fun `closed review tasks are not listed or assignable and other roles cannot access queue`() {
		val task = reviewTask()
		val officer = user("officer", Role.OFFICER.code)
		val customer = user("other", Role.CUSTOMER.code)
		assertFailsWith<ForbiddenException> { service.list(customer) }
		task.claim.status = ClaimStatus.REJECTED
		claims.saveAndFlush(task.claim)
		assertEquals(emptyList(), service.list(officer))
		assertFailsWith<ConflictException> { service.claim(requireNotNull(task.id), officer) }
	}

	private fun user(name: String, role: String) =
		users.save(User(email = "$name@example.com", fullName = name, role = role))

	private fun vehicleAndPolicy(customer: User): Vehicle {
		val vehicle = vehicles.save(Vehicle(owner = customer, registrationNumber = "TASK-VEH", make = "A", model = "B", year = 2020))
		policies.save(Policy(
			policyNumber = "TASK-POLICY", customer = customer, vehicle = vehicle,
			startDate = LocalDate.now().minusDays(1), endDate = LocalDate.now().plusYears(1),
		))
		return vehicle
	}

	private fun reviewTask(): ClaimReviewTask {
		val customer = user("customer", Role.CUSTOMER.code)
		val vehicle = vehicleAndPolicy(customer)
		val policy = policies.findAll().single()
		val claim = claims.save(Claim(
			claimNumber = "TASK-CLAIM", customer = customer, vehicle = vehicle, policy = policy,
			status = ClaimStatus.SUBMITTED,
		))
		return tasks.save(ClaimReviewTask(claim = claim))
	}
}
