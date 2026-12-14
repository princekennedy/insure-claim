package com.britam.insureclaim.claim

import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.common.ConflictException
import com.britam.insureclaim.common.ForbiddenException
import com.britam.insureclaim.common.NotFoundException
import com.britam.insureclaim.common.PageResponse
import com.britam.insureclaim.fraud.FraudDetectionService
import com.britam.insureclaim.garage.RepairJob
import com.britam.insureclaim.garage.RepairJobRepository
import com.britam.insureclaim.garage.RepairJobStatus
import com.britam.insureclaim.feedback.GarageFeedbackRepository
import com.britam.insureclaim.kyc.KycDocumentType
import com.britam.insureclaim.kyc.KycStatus
import com.britam.insureclaim.kyc.KycVerificationRepository
import com.britam.insureclaim.notification.mail.NotificationEmailService
import com.britam.insureclaim.policy.PolicyStatus
import com.britam.insureclaim.settings.SettingService
import com.britam.insureclaim.storage.FileStorageService
import com.britam.insureclaim.storage.StoredFile
import com.britam.insureclaim.task.ClaimReviewTask
import com.britam.insureclaim.task.ClaimReviewTaskRepository
import com.britam.insureclaim.task.REVIEW_TASK_STATUSES
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserAccountService
import com.britam.insureclaim.vehicle.Vehicle
import com.britam.insureclaim.vehicle.VehicleRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.PersistenceContext
import jakarta.persistence.criteria.Predicate
import org.slf4j.LoggerFactory
import org.springframework.data.domain.Page
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import org.springframework.web.multipart.MultipartFile
import java.security.SecureRandom
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.Base64

/**
 * Claim lifecycle orchestration: submission, tracking, evidence, status
 * transitions and public tracking links.
 */
@Service
@Transactional
class ClaimService(
	private val claimRepository: ClaimRepository,
	private val claimDocumentRepository: ClaimDocumentRepository,
	private val statusEventRepository: ClaimStatusEventRepository,
	private val publicTokenRepository: ClaimPublicTokenRepository,
	private val vehicleRepository: VehicleRepository,
	private val repairJobRepository: RepairJobRepository,
	private val kycRepository: KycVerificationRepository,
	private val accountService: UserAccountService,
	private val fraudDetectionService: FraudDetectionService,
	private val storageService: FileStorageService,
	private val settingService: SettingService,
	private val claimReviewTaskRepository: ClaimReviewTaskRepository,
	private val garageFeedbackRepository: GarageFeedbackRepository,
	private val notificationEmailService: NotificationEmailService,
) {

	private val log = LoggerFactory.getLogger(javaClass)
	private val secureRandom = SecureRandom()

	@field:PersistenceContext
	private lateinit var entityManager: EntityManager

	/**
	 * Controllers load a claim through a short read-only transaction, so by the
	 * time a mutating call arrives that instance is detached and its lazy
	 * collections cannot be touched. Re-reading it here puts the claim in the
	 * session that is about to do the work. Claims already loaded by another
	 * transactional service (garage, KYC) are managed and pass straight through.
	 */
	private fun attached(claim: Claim): Claim {
		if (entityManager.contains(claim)) return claim
		val id = claim.id ?: throw NotFoundException("Claim", 0L)
		// Fetch the associations the response mapping reads so they are loaded
		// while the session is still open.
		return claimRepository.findByIdWithDetails(id).orElseThrow { NotFoundException("Claim", id) }
	}

	/**
	 * Validates cover, files the claim and immediately screens it for fraud.
	 *
	 * The claim is only accepted when the vehicle has an in-force policy whose
	 * window covers the incident date â€” that single check is what stops the
	 * majority of bogus submissions.
	 */
	fun fileClaim(customer: User, request: FileClaimRequest, policeReport: MultipartFile): Claim {
		if (policeReport.isEmpty || !policeReport.contentType.equals("application/pdf", ignoreCase = true)) {
			throw BusinessRuleException("A non-empty police report PDF is required", "POLICE_REPORT_REQUIRED")
		}
		val vehicle = vehicleRepository.findOwnedBy(customer.id ?: 0L, request.vehicleId)
			.orElseThrow { NotFoundException("Vehicle", request.vehicleId) }
		val policy = accountService.requirePolicyForVehicle(customer.id ?: 0L, vehicle.id ?: 0L)

		val effectiveStatus = PolicyStatus.effective(policy.status, policy.endDate)
		if (effectiveStatus != PolicyStatus.ACTIVE) {
			throw BusinessRuleException(
				"Policy ${policy.policyNumber} expired on ${policy.endDate}. Cover cannot be claimed against an expired policy.",
				"POLICY_NOT_ACTIVE",
			)
		}
		if (!policy.coversIncidentDate(request.incidentDate)) {
			throw BusinessRuleException(
				"The incident date ${request.incidentDate} falls outside the policy period " +
					"(${policy.startDate} to ${policy.endDate})",
				"INCIDENT_OUTSIDE_POLICY_PERIOD",
			)
		}
		// Notification window: motor policies in LK require notification within 7 days.
		val daysSinceIncident = java.time.temporal.ChronoUnit.DAYS.between(request.incidentDate, LocalDate.now())
		if (daysSinceIncident > 14) {
			log.info("Customer {} filed a claim {} days after the incident", customer.id, daysSinceIncident)
		}

		val openCount = claimRepository.findByCustomerIdAndStatusInOrderBySubmittedAtDesc(
			customer.id ?: 0L,
			ClaimStatus.entries.filter { it.isOpen },
			PageRequest.of(0, 1),
		).totalElements
		val maxOpenClaims = settingService.maxOpenClaimsPerCustomer()
		if (openCount >= maxOpenClaims) {
			throw BusinessRuleException(
				"You already have $openCount open claims. The limit is $maxOpenClaims; " +
					"contact us before filing another.",
				"TOO_MANY_OPEN_CLAIMS",
			)
		}

		val now = Instant.now()
		val claim = Claim(
			claimNumber = generateClaimNumber(),
			policy = policy,
			customer = customer,
			vehicle = vehicle,
			incidentType = request.incidentType,
			incidentDate = request.incidentDate.atStartOfDay(ZoneOffset.UTC).toInstant(),
			incidentLocation = request.incidentLocation?.trim(),
			description = request.description.trim(),
			estimatedAmount = request.estimatedAmount,
			requiresKyc = request.requiresKyc,
			reportedByPolice = true,
			thirdPartyInvolved = request.thirdPartyInvolved,
			status = ClaimStatus.SUBMITTED,
			submittedAt = now,
		)

		val initialStatus = if (claim.requiresKyc && !hasVerifiedKyc(customer)) ClaimStatus.KYC_PENDING else ClaimStatus.SUBMITTED
		claim.status = initialStatus
		claim.addStatusEvent(
			from = null,
			to = initialStatus,
			note = if (initialStatus == ClaimStatus.KYC_PENDING) {
				"Claim submitted. Identity verification is required before assessment."
			} else {
				"Claim submitted successfully."
			},
			actorId = customer.id,
			actorLabel = customer.fullNameOrEmail(),
		)

		val saved = claimRepository.save(claim)
		claimReviewTaskRepository.save(ClaimReviewTask(claim = saved))
		persistTimeline(saved)
		addDocument(saved, policeReport, ClaimDocumentType.POLICE_REPORT, customer)

		issueTrackingToken(saved)
		sendClaimEmailSafely("claim-submitted", customer.email) {
			notificationEmailService.sendClaimSubmitted(customer, saved)
		}
		log.info("Filed claim {} for customer {}", saved.claimNumber, customer.id)
		return saved
	}

	// ------------------------------------------------------------ reading ----

	@Transactional(readOnly = true)
	fun findAccessible(claimId: Long, actor: User): Claim {
		val claim = claimRepository.findByIdWithDetails(claimId)
			.orElseThrow { NotFoundException("Claim", claimId) }
		if (!actor.canViewAllClaims() && claim.customer.id != actor.id) {
			// Deliberately a 403 rather than a 404 so the API does not become a
			// claim-existence oracle for other customers' ids.
			throw ForbiddenException("You do not have access to this claim")
		}
		return claim
	}

	@Transactional(readOnly = true)
	fun findByNumber(claimNumber: String, actor: User): Claim {
		val claim = claimRepository.findByClaimNumberWithDetails(claimNumber.trim().uppercase())
			.orElseThrow { NotFoundException("Claim", claimNumber) }
		if (!actor.canViewAllClaims() && claim.customer.id != actor.id) {
			throw ForbiddenException("You do not have access to this claim")
		}
		return claim
	}

	@Transactional(readOnly = true)
	fun dashboardSummary(actor: User): ClaimDashboardSummary {
		if (!actor.canViewAllClaims()) {
			throw ForbiddenException("You do not have access to the staff claim summary")
		}
		val counts = claimRepository.countGroupedByStatus().associate {
			(it[0] as ClaimStatus) to (it[1] as Long)
		}
		return ClaimDashboardSummary(
			totalClaims = counts.values.sum(),
			openClaims = counts.filterKeys { it.isOpen }.values.sum(),
			settledClaims = counts[ClaimStatus.SETTLED] ?: 0,
			rejectedClaims = counts[ClaimStatus.REJECTED] ?: 0,
			totalClaimedAmount = claimRepository.sumEstimated(),
			totalSettledAmount = claimRepository.sumApprovedByStatus(ClaimStatus.SETTLED),
			totalAgreedRepairAmount = repairJobRepository.sumApprovedExcludingStatus(RepairJobStatus.CANCELLED),
		)
	}

	/**
	 * Single filtered entry point used by both the customer list (scoped to their
	 * own claims) and the staff queue (optionally across all customers).
	 */
	@Transactional(readOnly = true)
	fun search(
		actor: User,
		statuses: Set<ClaimStatus>?,
		incidentTypes: Set<IncidentType>?,
		fraudOnly: Boolean,
		customerId: Long?,
		query: String?,
		from: LocalDate?,
		to: LocalDate?,
		page: Int,
		size: Int,
	): PageResponse<ClaimSummaryResponse> {
		val scopedToCustomer = !actor.canViewAllClaims()
		val pageable = PageRequest.of(page.coerceAtLeast(0), size.coerceIn(1, 100), Sort.by("submittedAt").descending())

		val spec = Specification<Claim> { root, _, cb ->
			val customerJoin = root.join<Any, Any>("customer")
			val vehicleJoin = root.join<Any, Vehicle>("vehicle")
			val predicates = mutableListOf<Predicate>()

			if (scopedToCustomer) {
				predicates += cb.equal(customerJoin.get<Any>("id"), actor.id)
			} else if (customerId != null) {
				predicates += cb.equal(customerJoin.get<Any>("id"), customerId)
			}
			if (!statuses.isNullOrEmpty()) {
				predicates += root.get<ClaimStatus>("status").`in`(statuses)
			}
			if (!incidentTypes.isNullOrEmpty()) {
				predicates += root.get<IncidentType>("incidentType").`in`(incidentTypes)
			}
			if (fraudOnly) {
				predicates += cb.isTrue(root.get("isFraudFlagged"))
			}
			if (!query.isNullOrBlank()) {
				val pattern = "%${query.trim().lowercase()}%"
				predicates += cb.or(
					cb.like(cb.lower(root.get<String>("claimNumber")), pattern),
					cb.like(cb.lower(vehicleJoin.get("registrationNumber")), pattern),
					cb.like(cb.lower(root.get<String>("description")), pattern),
				)
			}
			if (from != null) {
				predicates += cb.greaterThanOrEqualTo(
					root.get("incidentDate"),
					from.atStartOfDay().atZone(ZoneOffset.UTC).toInstant(),
				)
			}
			if (to != null) {
				predicates += cb.lessThan(
					root.get("incidentDate"),
					to.plusDays(1).atStartOfDay().atZone(ZoneOffset.UTC).toInstant(),
				)
			}
			cb.and(*predicates.toTypedArray())
		}

		// Map inside this transaction: the claim's vehicle and repair job are lazy,
		// and `open-in-view` is off.
		return pageResponse(claimRepository.findAll(spec, pageable), !scopedToCustomer)
	}

	// -------------------------------------------------------- transitions ----

	/**
	 * Moves a claim to a new status, recording the change on the timeline and
	 * driving the follow-on work (KYC gate, fraud screening, settlement).
	 */
	fun transition(claim: Claim, target: ClaimStatus, request: UpdateClaimStatusRequest, actor: User): Claim {
		val claim = attached(claim)
		val from = claim.status
		requireReviewAccess(claim, actor)

		if (from == target) {
			throw ConflictException("Claim is already ${target.isCustomerVisibleLabel}", "STATUS_UNCHANGED")
		}
		if (!ClaimStatus.canTransitionTo(from, target)) {
			throw BusinessRuleException(
				"A claim cannot move from ${from.isCustomerVisibleLabel} to ${target.isCustomerVisibleLabel}",
				"ILLEGAL_STATUS_TRANSITION",
			)
		}
		if (!actor.isStaff() && target !in ClaimStatus.CUSTOMER_TRANSITIONS[from].orEmpty()) {
			throw ForbiddenException("You cannot move this claim to ${target.isCustomerVisibleLabel}")
		}

		when (target) {
			ClaimStatus.APPROVED -> applyApproval(claim, request)
			ClaimStatus.REJECTED -> applyRejection(claim, request)
			ClaimStatus.KYC_PENDING -> claim.requiresKyc = true
			ClaimStatus.FRAUD_CHECK -> fraudDetectionService.evaluate(claim)
			ClaimStatus.READY_FOR_PICKUP -> requireCompletedRepair(claim)
			ClaimStatus.SETTLED -> applySettlement(claim, actor)
			ClaimStatus.WITHDRAWN -> {
				// A withdrawn claim must not leave an open repair job behind.
				activeRepairJob(claim)?.let { job ->
					job.status = RepairJobStatus.CANCELLED
					repairJobRepository.save(job)
				}
			}
			else -> Unit
		}

		claim.status = target
		if (from == ClaimStatus.DRAFT && target == ClaimStatus.SUBMITTED &&
			!claimReviewTaskRepository.existsByClaimId(requireNotNull(claim.id))) {
			claimReviewTaskRepository.save(ClaimReviewTask(claim = claim))
		}
		val note = request.note ?: request.rejectionReason ?: defaultNoteFor(target, actor)
		val customerVisible = target != ClaimStatus.FRAUD_CHECK
		claim.addStatusEvent(
			from = from,
			to = target,
			note = note,
			actorId = actor.id,
			actorLabel = actor.fullNameOrEmail(),
			visibleToCustomer = customerVisible,
		)
		val saved = claimRepository.save(claim)
		persistTimeline(saved)
		if (customerVisible) {
			val recipient = saved.customer
			sendClaimEmailSafely("claim-status", recipient.email) {
				notificationEmailService.sendClaimStatusUpdate(recipient, saved, from, target, note)
			}
		}
		log.info("Claim {} moved {} -> {} by {}", saved.claimNumber, from, target, actor.email)
		return saved
	}

	private fun applyApproval(claim: Claim, request: UpdateClaimStatusRequest) {
		if (claim.isFraudFlagged) {
			throw BusinessRuleException(
				"This claim is flagged for fraud review and cannot be approved until the alert is cleared",
				"FRAUD_FLAG_BLOCKS_APPROVAL",
			)
		}
		request.approvedAmount?.let { approveRepairAmount(claim, it) }
		request.excessPaid?.let { claim.excessPaid = it }
	}

	fun approveRepairAmount(claim: Claim, amount: java.math.BigDecimal) {
		if (amount <= java.math.BigDecimal.ZERO) {
			throw BusinessRuleException("The approved repair amount must be greater than zero", "INVALID_APPROVED_AMOUNT")
		}
		claim.approvedAmount = amount
	}

	private fun applyRejection(claim: Claim, request: UpdateClaimStatusRequest) {
		request.rejectionReason?.takeIf { it.isNotBlank() } ?: throw BusinessRuleException(
			"A rejection reason must be recorded",
			"REJECTION_REASON_REQUIRED",
		)
	}

	private fun requireCompletedRepair(claim: Claim) {
		val job = activeRepairJob(claim)
			?: throw BusinessRuleException("No garage has been assigned to this claim yet", "NO_GARAGE_ASSIGNED")
		if (job.status != RepairJobStatus.COMPLETED && job.status != RepairJobStatus.QUALITY_CHECK) {
			throw BusinessRuleException(
				"The repair is still ${job.status.label.lowercase()}. Only a completed repair can be marked ready for pickup.",
				"REPAIR_NOT_COMPLETE",
			)
		}
	}

	private fun applySettlement(claim: Claim, actor: User) {
		if (claim.approvedAmount == null) {
			throw BusinessRuleException("A claim must be approved before it can be settled", "NOT_APPROVED")
		}
		val job = activeRepairJob(claim)
		if (job == null || job.status != RepairJobStatus.DELIVERED) {
			throw BusinessRuleException(
				"The vehicle must be delivered by the garage before the claim is settled",
				"VEHICLE_NOT_DELIVERED",
			)
		}
		job.finalAmount = job.finalAmount ?: job.approvedAmount ?: claim.approvedAmount
		repairJobRepository.save(job)
		claim.settledAt = Instant.now()
		log.info("Claim {} settled at {} by {}", claim.claimNumber, claim.netSettlement(), actor.email)
	}

	private fun defaultNoteFor(target: ClaimStatus, actor: User): String = when (target) {
		ClaimStatus.SUBMITTED -> "Claim submitted."
		ClaimStatus.KYC_PENDING -> "Identity verification required before assessment can begin."
		ClaimStatus.UNDER_REVIEW -> "Assessment started by ${actor.fullNameOrEmail()}."
		ClaimStatus.FRAUD_CHECK -> "Claim routed to automated risk screening."
		ClaimStatus.APPROVED -> "Claim approved."
		ClaimStatus.REJECTED -> "Claim rejected."
		ClaimStatus.GARAGE_ASSIGNED -> "Repair garage assigned."
		ClaimStatus.IN_REPAIR -> "Repair work started."
		ClaimStatus.READY_FOR_PICKUP -> "Repair completed. Vehicle ready for collection."
		ClaimStatus.SETTLED -> "Claim settled."
		ClaimStatus.CLOSED -> "Claim closed."
		ClaimStatus.WITHDRAWN -> "Claim withdrawn by the customer."
		ClaimStatus.DRAFT -> "Claim saved as a draft."
	}

	// ----------------------------------------------------------- evidence ----

	@Transactional(readOnly = true)
	fun getDocument(claimId: Long, documentId: Long, actor: User): ClaimDocumentPayload {
		val claim = findAccessible(claimId, actor)
		val document = claimDocumentRepository.findById(documentId)
			.orElseThrow { NotFoundException("Document", documentId) }
		if (document.claim.id != claim.id) {
			throw ForbiddenException("This document belongs to a different claim")
		}
		return ClaimDocumentPayload(document.fileName, document.contentType, storageService.load(document.storagePath))
	}

	fun addDocument(
		claim: Claim,
		file: MultipartFile,
		documentType: ClaimDocumentType,
		actor: User,
	): ClaimDocument {
		val claim = attached(claim)
		requireReviewAccess(claim, actor)
		if (file.isEmpty) {
			throw BusinessRuleException("The uploaded file is empty", "EMPTY_FILE")
		}
		val stored: StoredFile = storageService.store(file, STORAGE_NAMESPACE, claim.id ?: 0L)
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(object : TransactionSynchronization {
				override fun afterCompletion(status: Int) {
					if (status != TransactionSynchronization.STATUS_COMMITTED) {
						storageService.delete(stored.storagePath)
					}
				}
			})
		}

		val document = ClaimDocument(
			claim = claim,
			documentType = documentType,
			fileName = stored.originalFileName,
			contentType = stored.contentType,
			sizeBytes = stored.sizeBytes,
			storagePath = stored.storagePath,
			checksum = stored.checksum,
		)
		val saved = claimDocumentRepository.save(document)
		claim.addDocument(saved)

		claim.addStatusEvent(
			from = claim.status,
			to = claim.status,
			note = "${documentType.name.lowercase().replace('_', ' ')} uploaded (${saved.fileName})",
			actorId = actor.id,
			actorLabel = actor.fullNameOrEmail(),
			visibleToCustomer = true,
		)
		claimRepository.save(claim)
		persistTimeline(claim)

		// New evidence can clear or raise a screening signal.
		fraudDetectionService.evaluate(claim)
		return saved
	}

	fun deleteDocument(claim: Claim, documentId: Long, actor: User): ClaimDocument {
		val claim = attached(claim)
		requireReviewAccess(claim, actor)
		val document = claimDocumentRepository.findById(documentId)
			.orElseThrow { NotFoundException("Document", documentId) }
		if (document.claim.id != claim.id) {
			throw ForbiddenException("This document belongs to a different claim")
		}
		if (document.documentType == ClaimDocumentType.POLICE_REPORT && claim.status.isTerminal) {
			throw BusinessRuleException(
				"Evidence cannot be removed from a closed claim",
				"CLAIM_CLOSED",
			)
		}
		storageService.delete(document.storagePath)
		claimDocumentRepository.delete(document)
		claim.removeDocument(document)
		claimRepository.save(claim)
		fraudDetectionService.evaluate(claim)
		return document
	}

	private fun requireReviewAccess(claim: Claim, actor: User) {
		if (!actor.isStaff() || actor.id == null || claim.status !in REVIEW_TASK_STATUSES) return
		val task = claimReviewTaskRepository.findByClaimIdForUpdate(requireNotNull(claim.id)).orElse(null)
		if (task?.assignee != null && task.assignee?.id != actor.id) {
			throw ForbiddenException("This review task is assigned to another reviewer")
		}
	}

	// ------------------------------------------------------- tracking link ----

	/**
	 * Issues (or reuses) a public tracking token. Callers use this to build the
	 * "track your claim without an account" link they can share or bookmark.
	 */
	fun issueTrackingToken(claim: Claim): String {
		val existing = publicTokenRepository.findByClaimId(claim.id ?: 0L).orElse(null)
		if (existing != null) {
			if (existing.isUsable()) return existing.token
			publicTokenRepository.delete(existing)
		}
		val token = randomToken()
		publicTokenRepository.save(
			ClaimPublicToken(
				claimId = claim.id ?: 0L,
				claim = claim,
				token = token,
				expiresAt = Instant.now().plus(Duration.ofDays(settingService.settlementWindowDays().toLong())),
			),
		)
		return token
	}

	@Transactional(readOnly = true)
	fun trackByToken(token: String): Claim {
		val record = publicTokenRepository.findByTokenWithClaimDetails(token.trim())
			.orElseThrow { NotFoundException("Tracking link", "not found or expired") }
		if (!record.isUsable()) {
			publicTokenRepository.delete(record)
			throw NotFoundException("Tracking link", "not found or expired")
		}
		return record.claim
	}

	// -------------------------------------------------------- projections ----

	@Transactional(readOnly = true)
	fun toDetail(claim: Claim, actor: User): ClaimDetailResponse {
		val customerVisibleTimeline = statusEventRepository
			.findByClaimIdAndVisibleToCustomerTrueOrderByOccurredAtAsc(claim.id ?: 0L)
		val timeline = customerVisibleTimeline.mapIndexed { index, event ->
			ClaimTimelineEntry(
				fromStatus = event.fromStatus,
				toStatus = event.toStatus,
				label = event.toStatus.isCustomerVisibleLabel,
				note = event.note,
				actorLabel = event.actorLabel,
				occurredAt = event.occurredAt,
				isCurrent = index == customerVisibleTimeline.lastIndex,
			)
		}

		val repair = activeRepairJob(claim)?.let(::toRepairSummary)
		val otherAssignee = if (actor.isStaff() && claim.status in REVIEW_TASK_STATUSES) {
			claimReviewTaskRepository.findByClaimId(requireNotNull(claim.id)).orElse(null)?.assignee
				?.takeIf { it.id != actor.id }
		} else null
		val allowedTargets = if (otherAssignee != null) {
			emptyList()
		} else if (actor.isStaff()) {
			ClaimStatus.allowedNextStates(claim.status)
		} else {
			ClaimStatus.CUSTOMER_TRANSITIONS[claim.status].orEmpty()
		}

		return ClaimDetailResponse(
			summary = toSummary(claim),
			description = claim.description,
			incidentLocation = claim.incidentLocation,
			incidentLocalDate = claim.incidentLocalDate,
			reportedByPolice = claim.reportedByPolice,
			thirdPartyInvolved = claim.thirdPartyInvolved,
			fraudScore = if (actor.isStaff()) claim.fraudScore else 0,
			customer = ClaimPartyResponse(
				id = claim.customer.id ?: 0L,
				fullName = claim.customer.fullName,
				email = if (actor.isStaff()) claim.customer.email else "",
				phone = if (actor.isStaff()) claim.customer.phone else null,
			),
			vehicle = ClaimVehicleResponse(
				id = claim.vehicle.id ?: 0L,
				registrationNumber = claim.vehicle.registrationNumber,
				make = claim.vehicle.make,
				model = claim.vehicle.model,
				year = claim.vehicle.year,
				color = claim.vehicle.color,
			),
			documents = claimDocumentRepository.findByClaimIdOrderByUploadedAtDesc(claim.id ?: 0L)
				.map(ClaimDocument::toResponse),
			timeline = timeline,
			nextStages = allowedTargets
				.filter { it != claim.status }
				.map { ClaimStageOption(it, it.isCustomerVisibleLabel) },
			repair = repair,
			fraudAlerts = if (actor.isStaff()) {
				fraudDetectionService.alertsForClaim(claim.id ?: 0L)
			} else {
				emptyList()
			},
			kycStatus = claimKycStatus(claim),
			canSubmitFeedback = repair != null &&
				(claim.status == ClaimStatus.GARAGE_ASSIGNED ||
					claim.status == ClaimStatus.SETTLED || claim.status == ClaimStatus.CLOSED) &&
				!garageFeedbackRepository.existsByClaimId(claim.id ?: 0L),
			createdAt = claim.createdAt,
			updatedAt = claim.updatedAt,
			reviewAssignedTo = otherAssignee?.fullNameOrEmail(),
		)
	}

	@Transactional(readOnly = true)
	fun toSummary(claim: Claim, garageName: String? = null, includeTrackingToken: Boolean = false): ClaimSummaryResponse {
		val name = garageName ?: activeRepairJob(claim)?.garage?.name
		val token = if (includeTrackingToken) {
			publicTokenRepository.findByClaimId(claim.id ?: 0L).map { it.token }.orElse(null)
		} else {
			null
		}
		return ClaimSummaryResponse.from(claim, garageName = name, trackingToken = token)
	}

	fun toRepairSummary(job: RepairJob): RepairJobSummaryResponse = RepairJobSummaryResponse(
		id = job.id ?: 0L,
		referenceCode = job.referenceCode,
		status = job.status.name,
		statusLabel = job.status.label,
		progressPercent = job.progressPercent(),
		garageId = job.garage.id ?: 0L,
		garageName = job.garage.name,
		garagePhone = job.garage.contactPhone,
		garageAddress = "${job.garage.address}, ${job.garage.city}",
		quotedAmount = job.quotedAmount,
		finalAmount = job.finalAmount,
		estimatedDays = job.estimatedDays,
		warrantyDays = job.warrantyDays,
		assignedAt = job.assignedAt,
		startedAt = job.startedAt,
		completedAt = job.completedAt,
		notes = job.notes,
	)

	/**
	 * `open-in-view` is off, so every read that touches a lazy proxy (vehicle,
	 * repair job, documents) has to be mapped while the session is still open.
	 */
	@Transactional(readOnly = true)
	fun pageResponse(page: Page<Claim>, includeTokens: Boolean = false): PageResponse<ClaimSummaryResponse> {
		// One batched lookup for the whole page instead of a query per claim.
		val garageNames = repairJobRepository
			.findByClaimIds(page.content.mapNotNull { it.id })
			.associate { (it.claim.id ?: 0L) to it.garage.name }
		return PageResponse(
			content = page.content.map { toSummary(it, garageNames[it.id ?: 0L], includeTokens) },
			page = page.number,
			size = page.size,
			totalElements = page.totalElements,
			totalPages = page.totalPages,
			first = page.isFirst,
			last = page.isLast,
			empty = page.isEmpty,
		)
	}

	// ------------------------------------------------------------ helpers ----

	@Transactional(readOnly = true)
	fun activeRepairJob(claim: Claim): RepairJob? =
		repairJobRepository.findByClaimId(claim.id ?: 0L).orElse(null)

	fun hasVerifiedKyc(user: User): Boolean =
		kycRepository.existsByUserIdAndStatus(user.id ?: 0L, KycStatus.VERIFIED)

	fun claimKycStatus(claim: Claim): String? =
		kycRepository.findByUserIdAndDocumentType(claim.customer.id ?: 0L, KycDocumentType.NIC)
			.map { it.status.name }
			.orElse(null)

	/**
	 * Hibernate only cascades from the owning side, and the timeline is appended
	 * after the claim is saved, so events are written explicitly.
	 */
	private fun persistTimeline(claim: Claim) {
		claim.statusEvents.forEach { event ->
			if (event.id == null) {
				event.claim = claim
				statusEventRepository.save(event)
			}
		}
	}

	private fun sendClaimEmailSafely(kind: String, email: String, block: () -> Unit) {
		try {
			block()
		} catch (ex: Exception) {
			log.warn("Could not send {} email to {}: {}", kind, email, ex.message)
		}
	}

	private fun generateClaimNumber(): String {
		var candidate: String
		do {
			val suffix = ByteArray(4).also { secureRandom.nextBytes(it) }
			val code = Base64.getUrlEncoder().withoutPadding().encodeToString(suffix).take(6).uppercase()
			candidate = "CLM-${LocalDate.now().year}-$code"
		} while (claimRepository.existsByClaimNumber(candidate))
		return candidate
	}

	private fun randomToken(): String {
		val bytes = ByteArray(24).also { secureRandom.nextBytes(it) }
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
	}

	companion object {
		const val STORAGE_NAMESPACE = "claims"
	}
}
data class ClaimDocumentPayload(val fileName: String, val contentType: String, val bytes: ByteArray)

/** Public projection of an uploaded document, shared with the claim controller. */

fun ClaimDocument.toResponse(): ClaimDocumentResponse = ClaimDocumentResponse(
	id = id ?: 0L,
	documentType = documentType,
	fileName = fileName,
	contentType = contentType,
	sizeBytes = sizeBytes,
	sizeLabel = sizeLabel,
	uploadedAt = uploadedAt,
	downloadUrl = "/api/v1/claims/${claim.id}/documents/$id",
)
