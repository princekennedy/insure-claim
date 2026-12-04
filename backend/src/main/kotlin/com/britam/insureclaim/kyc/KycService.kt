package com.britam.insureclaim.kyc

import com.britam.insureclaim.claim.ClaimRepository
import com.britam.insureclaim.claim.ClaimService
import com.britam.insureclaim.claim.ClaimStatus
import com.britam.insureclaim.claim.UpdateClaimStatusRequest
import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.common.ConflictException
import com.britam.insureclaim.common.ForbiddenException
import com.britam.insureclaim.common.NotFoundException
import com.britam.insureclaim.common.PageResponse
import com.britam.insureclaim.common.ValidationException
import com.britam.insureclaim.storage.LocalFileStorageService
import com.britam.insureclaim.role.Role
import com.britam.insureclaim.user.User
import com.britam.insureclaim.user.UserAccountService
import org.slf4j.LoggerFactory
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.multipart.MultipartFile
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@Service
@Transactional
class KycService(
	private val kycRepository: KycVerificationRepository,
	private val claimRepository: ClaimRepository,
	private val claimService: ClaimService,
	private val accountService: UserAccountService,
	private val storageService: LocalFileStorageService,
) {
	private val log = LoggerFactory.getLogger(javaClass)

	private val minimumClaimantAge = 18

	fun submit(
		userId: Long,
		request: KycSubmissionRequest,
		frontImage: MultipartFile?,
		backImage: MultipartFile?,
		selfie: MultipartFile?,
	): KycVerificationResponse {
		val customer = accountService.requireCustomer(userId)
		if (customer.isStaff()) {
			throw BusinessRuleException("Staff accounts do not submit identity documents", "STAFF_CANNOT_SUBMIT_KYC")
		}
		if (frontImage == null) {
			throw ValidationException(
				"A photo of the front of your identity document is required",
				"FRONT_IMAGE_REQUIRED",
			)
		}

		val documentNumber = request.documentNumber.trim().uppercase()
		val fullName = request.fullNameOnDocument.trim()

		val existing = kycRepository.findByUserIdAndDocumentType(userId, request.documentType).orElse(null)
		if (existing != null && existing.status.isBlocking) {
			throw ConflictException(
				"You already have a ${request.documentType.displayLabel.lowercase()} awaiting review (reference #${existing.id})",
				"KYC_ALREADY_IN_REVIEW",
			)
		}
		if (existing != null && !existing.reopenable()) {
			throw ConflictException(
				"Your ${request.documentType.displayLabel.lowercase()} was rejected and cannot be resubmitted. Contact support.",
				"KYC_RESUBMISSION_NOT_ALLOWED",
			)
		}

		val claim = request.claimId?.let { claimId ->
			val found = claimRepository.findById(claimId).orElseThrow { NotFoundException("Claim", claimId) }
			if (found.customer.id != userId) {
				throw ForbiddenException("This claim belongs to another customer")
			}
			found
		}

		val screening = applyAutomatedScreening(
			user = customer,
			documentType = request.documentType,
			documentNumber = documentNumber,
			fullName = fullName,
			dateOfBirth = request.dateOfBirth,
		)

		val verification = existing ?: KycVerification().apply {
			this.user = customer
		}
		verification.apply {
			this.user = customer
			this.claim = claim
			this.documentType = request.documentType
			this.documentNumber = documentNumber
			this.fullNameOnDoc = fullName
			this.dateOfBirth = request.dateOfBirth
			this.frontImagePath = storageService.store(frontImage, STORAGE_NAMESPACE, userId).storagePath
			this.backImagePath = backImage?.let { storageService.store(it, STORAGE_NAMESPACE, userId).storagePath }
			this.selfiePath = selfie?.let { storageService.store(it, STORAGE_NAMESPACE, userId).storagePath }
			this.status = KycStatus.PENDING
			this.failureReason = screening.reason
			this.confidenceScore = screening.confidence
			this.expiresAt = null
			this.resubmissionAllowed = false
			this.verifiedBy = null
			this.verifiedAt = null
			this.reviewAssignee = null
		}
		val saved = kycRepository.save(verification)

		log.info("KYC {} submitted for user {} and awaiting review", saved.id, userId)
		return screenedResponse(saved)
	}

	@Transactional(readOnly = true)
	fun history(userId: Long): List<KycVerificationResponse> =
		kycRepository.findByUserIdOrderBySubmittedAtDesc(userId)
			.map(::screenedResponse)

	@Transactional(readOnly = true)
	fun latest(userId: Long): KycVerificationResponse? =
		kycRepository.findFirstByUserIdOrderBySubmittedAtDesc(userId)
			.map(::screenedResponse)
			.orElse(null)

	@Transactional(readOnly = true)
	fun getOwn(userId: Long, verificationId: Long): KycVerificationResponse {
		val verification = kycRepository.findById(verificationId)
			.orElseThrow { NotFoundException("KYC verification", verificationId) }
		if (verification.user.id != userId) {
			throw ForbiddenException("This verification belongs to another customer")
		}
		return screenedResponse(verification)
	}

	fun decide(
		verificationId: Long,
		reviewer: User,
		approved: Boolean,
		reason: String?,
		resubmitAllowed: Boolean,
	): KycVerificationResponse {
		requireReviewer(reviewer)
		val verification = kycRepository.findForUpdate(verificationId)
			.orElseThrow { NotFoundException("KYC verification", verificationId) }
		if (!verification.status.isBlocking) {
			throw ConflictException(
				"This verification is ${verification.status.label.lowercase()} and is not awaiting review",
				"KYC_ALREADY_SETTLED",
			)
		}
		if (verification.reviewAssignee?.id != reviewer.id) {
			throw ForbiddenException("Only the assigned reviewer can decide this verification")
		}

		val now = Instant.now()
		verification.verifiedBy = reviewer.id
		verification.verifiedAt = now

		if (approved) {
			verification.status = KycStatus.VERIFIED
			verification.failureReason = null
			verification.resubmissionAllowed = false
			verification.expiresAt = verification.effectiveExpiry()
			verification.confidenceScore = maxOf(
				verification.confidenceScore ?: BigDecimal.ZERO,
				MANUAL_APPROVAL_CONFIDENCE,
			)
			releaseClaimsAwaitingKyc(verification.user)
		} else {
			verification.status = KycStatus.REJECTED
			verification.resubmissionAllowed = resubmitAllowed
			verification.failureReason = reason?.trim()?.takeIf { it.isNotEmpty() }
				?: "Documents could not be verified by the insurer"
			verification.confidenceScore = BigDecimal.ZERO
			verification.expiresAt = null
		}

		val saved = kycRepository.save(verification)
		log.info("KYC {} {} by {}", saved.id, if (approved) "approved" else "rejected", reviewer.email)
		return saved.toResponse()
	}

	@Transactional(readOnly = true)
	fun queue(status: KycStatus?, page: Int, size: Int): PageResponse<KycVerificationResponse> {
		val pageable = PageRequest.of(page.coerceAtLeast(0), size.coerceIn(1, 100))
		val effectiveStatus = status ?: KycStatus.PENDING
		return PageResponse.map(kycRepository.findByStatusOrderBySubmittedAtAsc(effectiveStatus, pageable)) {
			screenedResponse(it)
		}
	}

	@Transactional(readOnly = true)
	fun pendingQueueSnapshot(): List<KycVerificationResponse> =
		kycRepository.findByStatusOrderBySubmittedAtAscIdAsc(KycStatus.PENDING).map {
			screenedResponse(it).copy(assigneeId = it.reviewAssignee?.id, assigneeName = it.reviewAssignee?.fullNameOrEmail())
		}

	fun startReview(verificationId: Long, reviewer: User): KycReviewStartResponse {
		requireReviewer(reviewer)
		val verification = kycRepository.findForUpdate(verificationId)
			.orElseThrow { NotFoundException("KYC verification", verificationId) }
		if (!verification.status.isBlocking) {
			throw ConflictException("This verification is not awaiting review", "KYC_ALREADY_SETTLED")
		}
		val assignee = verification.reviewAssignee ?: reviewer.also {
			verification.reviewAssignee = it
			kycRepository.save(verification)
		}
		return KycReviewStartResponse(requireNotNull(assignee.id), assignee.fullNameOrEmail(), assignee.id == reviewer.id)
	}

	private fun requireReviewer(reviewer: User) {
		if (!reviewer.isStaff() || reviewer.role == Role.AGENT.code) {
			throw ForbiddenException("This role cannot review KYC verifications")
		}
	}

	@Transactional(readOnly = true)
	fun reviewDocumentNumber(verificationId: Long, reviewer: User): KycReviewDocumentNumber {
		if (!reviewer.isStaff()) {
			throw ForbiddenException("Only insurer staff can review identity document numbers")
		}
		val verification = kycRepository.findById(verificationId)
			.orElseThrow { NotFoundException("KYC verification", verificationId) }
		if (!verification.status.isBlocking) {
			throw ConflictException("This verification is not awaiting review", "KYC_ALREADY_SETTLED")
		}
		return KycReviewDocumentNumber(verification.documentNumber)
	}

	fun image(verificationId: Long, side: KycImageSide, reviewer: User): ImagePayload {
		if (!reviewer.isStaff()) {
			throw ForbiddenException("Only insurer staff can open identity document images")
		}
		val verification = kycRepository.findById(verificationId)
			.orElseThrow { NotFoundException("KYC verification", verificationId) }
		val path = when (side) {
			KycImageSide.FRONT -> verification.frontImagePath
			KycImageSide.BACK -> verification.backImagePath
			KycImageSide.SELFIE -> verification.selfiePath
		} ?: throw NotFoundException(side.name.lowercase(), verificationId)

		return ImagePayload(
			contentType = imageContentType(path),
			bytes = storageService.load(path),
		)
	}

	private data class Screening(
		val reason: String?,
		val confidence: BigDecimal?,
	)

	private fun screenedResponse(verification: KycVerification): KycVerificationResponse {
		val response = verification.toResponse()
		if (!verification.status.isBlocking || verification.documentType != KycDocumentType.NIC) return response
		val pendingResponse = response.copy(confidenceScore = null)
		// Re-screen pending records flagged by the old NIC format rule.
		if (verification.failureReason != "The national identity card number is not a valid format") {
			return pendingResponse
		}

		val screening = applyAutomatedScreening(
			user = verification.user,
			documentType = verification.documentType,
			documentNumber = verification.documentNumber,
			fullName = verification.fullNameOnDoc,
			dateOfBirth = verification.dateOfBirth,
			screenedOn = verification.submittedAt.atZone(ZoneOffset.UTC).toLocalDate(),
		)
		return pendingResponse.copy(failureReason = screening.reason)
	}

	private fun applyAutomatedScreening(
		user: User,
		documentType: KycDocumentType,
		documentNumber: String,
		fullName: String,
		dateOfBirth: LocalDate?,
		screenedOn: LocalDate = LocalDate.now(),
	): Screening {
		val candidate = KycVerification()
		candidate.user = user
		candidate.documentType = documentType
		candidate.documentNumber = documentNumber
		candidate.fullNameOnDoc = fullName
		candidate.dateOfBirth = dateOfBirth

		if (candidate.hasInvalidKnownNumberFormat()) {
			return Screening(
				reason = "The ${documentType.displayLabel.lowercase()} number is not a valid format",
				confidence = BigDecimal.ZERO,
			)
		}

		if (dateOfBirth != null &&
			dateOfBirth.plusYears(minimumClaimantAge.toLong()).isAfter(screenedOn)
		) {
			return Screening(
				reason = "The policyholder must be at least $minimumClaimantAge years old",
				confidence = if (documentType == KycDocumentType.NIC) null else BigDecimal.ZERO,
			)
		}

		if (fullName.isBlank() || user.nic.isNullOrBlank()) {
			return Screening(null, if (documentType == KycDocumentType.NIC) null else STRUCTURAL_PASS_CONFIDENCE)
		}

		if (!candidate.nameMatchesAccount(user.fullName)) {
			return Screening(
				reason = "Document name '$fullName' does not match the account holder",
				confidence = if (documentType == KycDocumentType.NIC) null else NAME_MISMATCH_CONFIDENCE,
			)
		}

		return Screening(null, if (documentType == KycDocumentType.NIC) null else STRUCTURAL_PASS_CONFIDENCE)
	}

	private fun releaseClaimsAwaitingKyc(customer: User) {
		val customerId = customer.id ?: return
		val waiting = claimRepository.findByCustomerIdAndStatusInOrderBySubmittedAtDesc(
			customerId,
			listOf(ClaimStatus.KYC_PENDING),
			PageRequest.of(0, MAX_RELEASED_CLAIMS),
		)
		if (waiting.isEmpty) return
		val systemActor = User().apply {
			email = SYSTEM_ACTOR_EMAIL
			password = ""
			fullName = "Digital KYC"
			role = "ADMIN"
		}
		waiting.forEach { claim ->
			claimService.transition(
				claim = claim,
				target = ClaimStatus.UNDER_REVIEW,
				request = UpdateClaimStatusRequest(
					status = ClaimStatus.UNDER_REVIEW,
					note = "Identity verified digitally; assessment can begin.",
				),
				actor = systemActor,
			)
		}
		log.info("Released {} claim(s) from the KYC gate for user {}", waiting.size, customerId)
	}

	private fun imageContentType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
		"png" -> "image/png"
		"webp" -> "image/webp"
		"heic" -> "image/heic"
		"pdf" -> "application/pdf"
		else -> "image/jpeg"
	}

	data class ImagePayload(val contentType: String, val bytes: ByteArray)

	companion object {
		const val STORAGE_NAMESPACE = "kyc"

		private const val SYSTEM_ACTOR_EMAIL = "system@insureclaim.local"
		private const val MAX_RELEASED_CLAIMS = 50

		private val STRUCTURAL_PASS_CONFIDENCE = BigDecimal("0.9400")
		private val NAME_MISMATCH_CONFIDENCE = BigDecimal("0.3500")
		private val MANUAL_APPROVAL_CONFIDENCE = BigDecimal("0.9900")
	}
}
