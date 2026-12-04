import { request } from './api';

export interface CustomerClaimActivity {
  id: number;
  claimNumber: string;
  statusLabel: string;
  occurredAt: string;
}

export function getRecentClaimActivity(): Promise<CustomerClaimActivity[]> {
  return request<CustomerClaimActivity[]>('/claims/recent-activity', { cache: 'no-store' });
}
