import { CLAIM_STATUS_LABELS, CLAIM_STATUS_PROGRESS } from '@/lib/types/claim';
import type { ClaimStageOption, ClaimStatus, ClaimTimelineEntry } from '@/lib/types/claim';

export function visibleNextStages(stages: ClaimStageOption[]): ClaimStageOption[] {
  const visible = stages.filter((stage) => stage.status !== 'FRAUD_CHECK' && stage.status !== 'GARAGE_ASSIGNED');
  const approved = visible.findIndex((stage) => stage.status === 'APPROVED');
  const rejected = visible.findIndex((stage) => stage.status === 'REJECTED');
  if (approved > rejected && rejected !== -1) {
    const [stage] = visible.splice(approved, 1);
    visible.splice(rejected, 0, stage);
  }
  return visible;
}

export function visibleClaimProgress(status: ClaimStatus, label: string, percent: number) {
  return status === 'FRAUD_CHECK'
    ? { label: CLAIM_STATUS_LABELS.UNDER_REVIEW, percent: CLAIM_STATUS_PROGRESS.UNDER_REVIEW }
    : { label, percent };
}

export function visibleClaimTimeline(timeline: ClaimTimelineEntry[]): ClaimTimelineEntry[] {
  const seen = new Set<ClaimStatus>();
  const visible = timeline.filter((entry) => {
    if (entry.toStatus === 'FRAUD_CHECK' || seen.has(entry.toStatus)) return false;
    seen.add(entry.toStatus);
    return true;
  });
  if (visible.length === 0) return visible;
  return visible.map((entry, index) => ({ ...entry, isCurrent: index === visible.length - 1 }));
}
