package com.britam.insureclaim.claim

import com.britam.insureclaim.common.Auditable
import com.britam.insureclaim.common.BusinessRuleException
import com.britam.insureclaim.common.PageResponse
import com.britam.insureclaim.security.CurrentUserResolver
import com.britam.insureclaim.user.UserAccountService
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.Parameter
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpHeaders
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.time.LocalDate
import java.time.Instant

@Tag(name = "Claims", description = "File claims, upload evidence, track progress and manage the claim queue")
@RestController
@RequestMapping("/api/v1/claims")
class ClaimController(
	private val claimService: ClaimService,
	private val accountService: UserAccountService,
	private val currentUser: CurrentUserResolver,
	private val publicTokenRepository: ClaimPublicTokenRepository,
) {

	@Operation(
		summary = "Public claim tracking — no sign-in required",
		description = "Look up a claim by its public tracking token. Safe to share via email or SMS.",
	)
	@GetMapping("/tracking/{token}")
	fun trackByToken(@PathVariable token: String): ClaimTrackingResponse {
		val claim = claimService.trackByToken(token)
		val tokenRecord = publicTokenRepository.findByClaimId(claim.id ?: 0L).orElse(null)
		return ClaimTrackingResponse(
			claimNumber = claim.claimNumber,
			status = claim.status,
			statusLabel = claim.status.isCustomerVisibleLabel,
			progressPercent = progressOf(claim.status),
			incidentType = claim.incidentType,
			incidentDate = claim.incidentDate,
			vehicleRegistration = claim.vehicle.registrationNumber,
			timeline = claim.statusEvents
				.sortedBy { it.occurredAt }
				.mapIndexed { index, event ->
					ClaimTimelineEntry(
						fromStatus = event.fromStatus,
						toStatus = event.toStatus,
						label = event.toStatus.isCustomerVisibleLabel,
						note = event.note,
						actorLabel = event.actorLabel,
						occurredAt = event.occurredAt,
						isCurrent = index == (claim.statusEvents.size - 1),
					)
				},
			trackingTokenExpiresAt = tokenRecord?.expiresAt ?: Instant.now(),
		)
	}

	@Operation(
		summary = "File a new claim",
		description = "Submit claim details and a required police report PDF for a vehicle with an in-force policy.",
	)
	@PostMapping(consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
	@Auditable(action = "CLAIM_CREATE", description = "Filed a new claim", entityType = "CLAIM", entityIdFromResponse = true)
	fun fileClaim(
		@Valid @RequestPart("claim") request: FileClaimRequest,
		@RequestPart("policeReport") policeReport: MultipartFile,
	): ResponseEntity<ClaimDetailResponse> {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val claim = claimService.fileClaim(actor, request, policeReport)
		return ResponseEntity.status(HttpStatus.CREATED)
			.body(claimService.toDetail(claim, actor))
	}

	@Operation(summary = "List claims (scoped to your own account, or all claims for staff)")
	@GetMapping
	fun list(
		@Parameter(description = "Filter by one or more claim statuses")
		@RequestParam(required = false) status: Set<ClaimStatus>? = null,
		@RequestParam(required = false) incidentType: Set<IncidentType>? = null,
		@Parameter(description = "Only claims flagged by fraud screening")
		@RequestParam(defaultValue = "false") fraudOnly: Boolean = false,
		@RequestParam(required = false) customerId: Long? = null,
		@Parameter(description = "Match claim number, vehicle registration or description")
		@RequestParam(required = false) query: String? = null,
		@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate? = null,
		@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate? = null,
		@RequestParam(defaultValue = "0") page: Int = 0,
		@RequestParam(defaultValue = "20") size: Int = 20,
	): PageResponse<ClaimSummaryResponse> {
		val actor = accountService.requireCustomer(currentUser.requireId())
		return claimService.search(
			actor = actor,
			statuses = status,
			incidentTypes = incidentType,
			fraudOnly = fraudOnly,
			customerId = customerId,
			query = query,
			from = from,
			to = to,
			page = page,
			size = size,
		)
	}

	@Operation(summary = "Claim totals for the staff dashboard")
	@GetMapping("/summary")
	fun summary(): ClaimDashboardSummary =
		claimService.dashboardSummary(accountService.requireCustomer(currentUser.requireId()))

	@Operation(summary = "Full claim view with timeline, documents and next available stages")
	@GetMapping("/{claimId}")
	fun get(@PathVariable claimId: Long): ClaimDetailResponse {
		val actor = accountService.requireCustomer(currentUser.requireId())
		return claimService.toDetail(claimService.findAccessible(claimId, actor), actor)
	}

	@Operation(summary = "Full claim view by claim number")
	@GetMapping("/by-number/{claimNumber}")
	fun getByNumber(@PathVariable claimNumber: String): ClaimDetailResponse {
		val actor = accountService.requireCustomer(currentUser.requireId())
		return claimService.toDetail(claimService.findByNumber(claimNumber, actor), actor)
	}

	@Operation(summary = "Move a claim to a new status")
	@PatchMapping("/{claimId}/status")
	@Auditable(action = "CLAIM_STATUS_UPDATE", description = "Changed claim status", entityType = "CLAIM")
	fun transition(
		@PathVariable claimId: Long,
		@Valid @RequestBody request: UpdateClaimStatusRequest,
	): ClaimDetailResponse {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val claim = claimService.findAccessible(claimId, actor)
		if (request.status == ClaimStatus.GARAGE_ASSIGNED) {
			throw BusinessRuleException("Assign a garage with a quotation and approved repair amount", "GARAGE_ASSIGNMENT_REQUIRED")
		}
		val updated = claimService.transition(claim, request.status, request, actor)
		return claimService.toDetail(updated, actor)
	}

	@Operation(summary = "Upload a photo, police report or other evidence")
	@PostMapping("/{claimId}/documents", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
	@Auditable(action = "CLAIM_DOCUMENT_UPLOAD", description = "Uploaded claim evidence", entityType = "CLAIM")
	fun uploadDocument(
		@PathVariable claimId: Long,
		@RequestPart("file") file: MultipartFile,
		@RequestParam(defaultValue = "OTHER") documentType: ClaimDocumentType,
	): ResponseEntity<ClaimDocumentResponse> {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val claim = claimService.findAccessible(claimId, actor)
		if (!actor.isStaff() && claim.status.isTerminal) {
			throw BusinessRuleException(
				"Evidence cannot be added to a ${claim.status.isCustomerVisibleLabel.lowercase()} claim",
				"CLAIM_CLOSED",
			)
		}
		val saved = claimService.addDocument(claim, file, documentType, actor)
		return ResponseEntity.status(HttpStatus.CREATED).body(saved.toResponse())
	}

	@Operation(summary = "View an uploaded document")
	@GetMapping("/{claimId}/documents/{documentId}")
	fun document(@PathVariable claimId: Long, @PathVariable documentId: Long): ResponseEntity<ByteArray> {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val payload = claimService.getDocument(claimId, documentId, actor)
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType(payload.contentType))
			.cacheControl(CacheControl.noStore())
			.header("X-Content-Type-Options", "nosniff")
			.header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(payload.fileName).build().toString())
			.body(payload.bytes)
	}

	@Operation(summary = "Remove an uploaded document")
	@DeleteMapping("/{claimId}/documents/{documentId}")
	@Auditable(action = "CLAIM_DOCUMENT_DELETE", description = "Removed claim evidence", entityType = "CLAIM_DOCUMENT")
	fun deleteDocument(
		@PathVariable claimId: Long,
		@PathVariable documentId: Long,
	): ResponseEntity<Void> {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val claim = claimService.findAccessible(claimId, actor)
		claimService.deleteDocument(claim, documentId, actor)
		return ResponseEntity.noContent().build()
	}

	@Operation(summary = "Issue or reuse a public tracking link for this claim")
	@PostMapping("/{claimId}/tracking-link")
	@Auditable(action = "CLAIM_TRACKING_LINK_CREATE", description = "Issued a public tracking link", entityType = "CLAIM")
	fun trackingLink(@PathVariable claimId: Long): TrackingLinkResponse {
		val actor = accountService.requireCustomer(currentUser.requireId())
		val claim = claimService.findAccessible(claimId, actor)
		val token = claimService.issueTrackingToken(claim)
		return TrackingLinkResponse(
			claimNumber = claim.claimNumber,
			token = token,
			path = "/track/$token",
		)
	}
}

data class TrackingLinkResponse(
	val claimNumber: String,
	val token: String,
	val path: String,
)

