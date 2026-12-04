import type { KycVerificationResponse } from '@/lib/types/kyc';
import type { ClaimTask } from '@/lib/types/task';

export type UnifiedTask = { type: 'Claim'; task: ClaimTask } | { type: 'KYC'; task: KycVerificationResponse };
export type TaskTypeFilter = 'all' | 'Claim' | 'KYC';
export type AssignmentFilter = 'all' | 'assigned' | 'unassigned';

export function isKycReviewDestination(hash: string): boolean {
  return hash === '#kyc-review';
}

export async function loadTaskSources(
  canViewClaims: boolean,
  fetchClaims: () => Promise<ClaimTask[]>,
  fetchKyc: () => Promise<KycVerificationResponse[]>,
  onSettled?: (result: { source: 'Claim'; tasks: ClaimTask[]; error: string } | { source: 'KYC'; tasks: KycVerificationResponse[]; error: string }) => void,
) {
  const errorText = (error: unknown) => error instanceof Error ? error.message : 'Unable to load tasks.';
  const claimsPromise = (canViewClaims ? Promise.resolve().then(fetchClaims) : Promise.resolve([]))
    .then((tasks) => ({ tasks, error: '' }), (error: unknown) => ({ tasks: [] as ClaimTask[], error: errorText(error) }))
    .then((result) => { if (canViewClaims) onSettled?.({ source: 'Claim', ...result }); return result; });
  const kycPromise = Promise.resolve().then(fetchKyc)
    .then((tasks) => ({ tasks, error: '' }), (error: unknown) => ({ tasks: [] as KycVerificationResponse[], error: errorText(error) }))
    .then((result) => { onSettled?.({ source: 'KYC', ...result }); return result; });
  const [claims, kyc] = await Promise.all([claimsPromise, kycPromise]);
  return {
    claims: claims.tasks,
    kyc: kyc.tasks,
    claimError: claims.error,
    kycError: kyc.error,
  };
}

export function filterUnifiedTasks(tasks: UnifiedTask[], search: string, type: TaskTypeFilter, status: string, assignment: AssignmentFilter): UnifiedTask[] {
  const query = search.trim().toLowerCase();
  return tasks.filter((entry) => {
    if (type !== 'all' && entry.type !== type) return false;
    const task = entry.task;
    const taskStatus = entry.type === 'Claim' ? entry.task.claimStatus : entry.task.status;
    if (status !== 'all' && status !== `${entry.type}:${taskStatus}`) return false;
    if (assignment !== 'all' && (entry.type !== 'Claim' || (assignment === 'unassigned') !== (entry.task.assigneeId == null))) return false;
    const fields = entry.type === 'Claim'
      ? [entry.task.claimNumber, task.customerName, entry.task.vehicleRegistration, entry.task.assigneeName || '', 'claim']
      : [String(entry.task.id), `KYC #${entry.task.id}`, task.customerName, entry.task.fullNameOnDocument, entry.task.documentLabel, entry.task.assigneeName || '', 'kyc'];
    return !query || fields.some((value) => value.toLowerCase().includes(query));
  });
}

export function paginateTasks(tasks: UnifiedTask[], page: number, size: number) {
  const pageCount = Math.max(1, Math.ceil(tasks.length / size));
  const currentPage = Math.max(0, Math.min(page, pageCount - 1));
  return { pageCount, currentPage, visible: tasks.slice(currentPage * size, (currentPage + 1) * size) };
}
