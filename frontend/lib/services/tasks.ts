import { request } from './api';
import { authenticatedRequest } from './auth';
import type { ClaimTask, TaskOfficer } from '../types/task';
import type { ClaimDetailResponse } from '../types/claim';

export function getTasks(): Promise<ClaimTask[]> {
  return authenticatedRequest(() => request<ClaimTask[]>('/tasks'));
}

export function getTaskOfficers(): Promise<TaskOfficer[]> {
  return authenticatedRequest(() => request<TaskOfficer[]>('/tasks/officers'));
}

export function claimTask(id: number): Promise<ClaimTask> {
  return authenticatedRequest(() => request<ClaimTask>(`/tasks/${id}/claim`, { method: 'POST' }));
}

export function openClaimTask(id: number, claimId: number): Promise<ClaimDetailResponse> {
  return request<ClaimDetailResponse>(`/tasks/${id}/open`, {
    method: 'POST',
    body: JSON.stringify({ claimId }),
  });
}

export function assignTask(id: number, officerId: number, onlyIfUnassigned = false): Promise<ClaimTask> {
  return authenticatedRequest(() => request<ClaimTask>(`/tasks/${id}/assignment`, {
    method: 'PUT',
    body: JSON.stringify({ officerId, onlyIfUnassigned }),
  }));
}
