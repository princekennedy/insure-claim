import type { KycVerificationResponse } from '@/lib/types/kyc';
import type { ClaimTask } from '@/lib/types/task';

export function filterClaimTasks(tasks: ClaimTask[], search: string, assignment: string, status: string): ClaimTask[] {
  const query = search.trim().toLowerCase();
  return tasks.filter((task) =>
    (!query || [task.claimNumber, task.customerName, task.vehicleRegistration, task.assigneeName || ''].some((value) => value.toLowerCase().includes(query)))
    && (assignment === 'all' || (assignment === 'unassigned') === (task.assigneeId == null))
    && (status === 'all' || task.claimStatus === status));
}

export function filterKycTasks(tasks: KycVerificationResponse[], search: string): KycVerificationResponse[] {
  const query = search.trim().toLowerCase();
  return tasks.filter((task) =>
    !query || [String(task.id), task.customerName, task.fullNameOnDocument, task.documentLabel].some((value) => value.toLowerCase().includes(query)));
}

export function claimQueueEmptyMessage(error: string, total: number): string {
  if (error && total === 0) return 'Unable to load claim tasks. Try again above.';
  return total ? 'No claims match these filters.' : 'No claim tasks in the queue.';
}
