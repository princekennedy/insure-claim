import type { PolicyResponse } from './policy';

export interface CustomerSummary {
  totalClaims: number;
  openClaims: number;
  acceptedClaims: number;
  settledClaims: number;
  rejectedClaims: number;
  totalClaimedAmount: number;
  totalApprovedAmount: number;
  totalSettledAmount: number;
  estimatedContribution: number;
  activePolicy: PolicyResponse | null;
  kycVerified: boolean;
  unreadConcerns: number;
}