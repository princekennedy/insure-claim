import { loadClaimsReport } from '../claims/claims-report';
import type { ClaimSummaryResponse } from '@/lib/types/claim';
import type { RepairJobResponse } from '@/lib/types/garage';

const MONTHS = 6;

export { loadClaimsReport as loadFinancialReport };

function cents(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid ${field} in financial data`);
  const result = Math.round(value * 100);
  if (!Number.isSafeInteger(result)) throw new Error(`${field} is too large to calculate safely`);
  return result;
}

function add(a: number, b: number): number {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new Error('Financial total is too large to calculate safely');
  return result;
}

export function sumAgreedRepairAmounts(jobs: RepairJobResponse[]): number {
  let total = 0;
  for (const job of jobs) {
    if (job.status === 'CANCELLED' || job.approvedAmount === null) continue;
    total = add(total, cents(job.approvedAmount, 'approved repair amount'));
  }
  return total / 100;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function buildFinancialReport(claims: ClaimSummaryResponse[], jobs: RepairJobResponse[], now = new Date()) {
  const claimsById = new Map(claims.map((claim) => [claim.id, claim]));
  const months = Array.from({ length: MONTHS }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - MONTHS + 1 + index, 1);
    return {
      key: monthKey(date),
      month: date.toLocaleString('en', { month: 'short', year: 'numeric' }),
      agreed: 0,
      excess: 0,
      insurer: 0,
    };
  });
  const garages = new Map<number, { name: string; jobs: number; agreed: number; excess: number; insurer: number }>();
  let excess = 0;
  let insurer = 0;
  let missingAmounts = 0;

  for (const job of jobs) {
    if (job.status === 'CANCELLED') continue;
    const claim = claimsById.get(job.claimId);
    if (!claim) throw new Error(`Claim for repair job ${job.referenceCode} is missing from the report`);
    if (job.approvedAmount === null) {
      missingAmounts += 1;
      continue;
    }
    const repair = cents(job.approvedAmount, 'approved repair amount');
    const contribution = Math.round(repair / 10);
    const share = repair - contribution;
    const date = new Date(job.assignedAt);
    if (Number.isNaN(date.getTime())) throw new Error('Invalid garage assignment date in financial data');

    excess = add(excess, contribution);
    insurer = add(insurer, share);
    const month = months.find((entry) => entry.key === monthKey(date));
    if (month) {
      month.agreed = add(month.agreed, repair);
      month.excess = add(month.excess, contribution);
      month.insurer = add(month.insurer, share);
    }
    const garage = garages.get(job.garage.id) ?? { name: job.garage.name, jobs: 0, agreed: 0, excess: 0, insurer: 0 };
    garage.jobs += 1;
    garage.agreed = add(garage.agreed, repair);
    garage.excess = add(garage.excess, contribution);
    garage.insurer = add(garage.insurer, share);
    garages.set(job.garage.id, garage);
  }

  return {
    agreed: sumAgreedRepairAmounts(jobs),
    excess: excess / 100,
    insurer: insurer / 100,
    missingAmounts,
    monthly: months.map(({ month, agreed, excess, insurer }) => ({
      month, agreed: agreed / 100, excess: excess / 100, insurer: insurer / 100,
    })),
    garages: [...garages.entries()].map(([id, garage]) => ({
      id, name: garage.name, jobs: garage.jobs,
      agreed: garage.agreed / 100, excess: garage.excess / 100, insurer: garage.insurer / 100,
    })).sort((a, b) => b.agreed - a.agreed || a.name.localeCompare(b.name)),
  };
}
