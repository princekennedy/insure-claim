package com.britam.insureclaim.claim

import com.britam.insureclaim.security.CurrentUserResolver
import io.swagger.v3.oas.annotations.Operation
import org.springframework.data.domain.PageRequest
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
@RequestMapping("/api/v1/claims")
class CustomerClaimActivityController(
	private val currentUser: CurrentUserResolver,
	private val statusEvents: ClaimStatusEventRepository,
) {
	@Operation(summary = "Recent customer-visible updates on the signed-in user's claims")
	@GetMapping("/recent-activity")
	@Transactional(readOnly = true)
	fun recentActivity(): List<CustomerClaimActivity> =
		statusEvents.findRecentCustomerActivity(currentUser.requireId(), PageRequest.of(0, 5)).map { event ->
			CustomerClaimActivity(
				id = requireNotNull(event.id),
				claimNumber = event.claim.claimNumber,
				statusLabel = event.toStatus.isCustomerVisibleLabel,
				occurredAt = event.occurredAt,
			)
		}
}

data class CustomerClaimActivity(
	val id: Long,
	val claimNumber: String,
	val statusLabel: String,
	val occurredAt: Instant,
)
