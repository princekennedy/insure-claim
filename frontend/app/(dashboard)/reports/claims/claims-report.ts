import { getClaims } from '@/lib/services/claims';
import { CLAIM_STATUS_LABELS, INCIDENT_TYPE_LABELS } from '@/lib/types/claim';
import type { ClaimSummaryResponse } from '@/lib/types/claim';
import type { RepairJobResponse } from '@/lib/types/garage';
import { loadGarageReportJobs } from '../garage/garage-report';

const PAGE_SIZE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const TERMINAL_STATUSES = new Set(['GARAGE_ASSIGNED', 'REJECTED', 'CLOSED', 'WITHDRAWN']);
const COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#8b5cf6', '#14b8a6', '#f97316'];

async function loadClaims(): Promise<ClaimSummaryResponse[]> {
  const claims: ClaimSummaryResponse[] = [];
  let page = 0;
  while (true) {
    const response = await getClaims(page, PAGE_SIZE);
    claims.push(...response.content);
    if (response.last) return claims;
    page += 1;
  }
}

export async function loadClaimsReport() {
  const [claims, jobs] = await Promise.all([loadClaims(), loadGarageReportJobs()]);
  return { claims, jobs };
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function claimDate(value: string, field: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ${field} in claims data`);
  return date;
}

export function buildClaimsReport(claims: ClaimSummaryResponse[], jobs: RepairJobResponse[], now = new Date()) {
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      key: monthKey(date),
      month: date.toLocaleString('en', { month: 'short', year: 'numeric' }),
      submitted: 0,
      assigned: 0,
    };
  });
  const statuses = new Map<string, number>();
  const types = new Map<string, number>();
  let pending = 0;
  let totalAssignmentDays = 0;
  let assignmentCount = 0;
  const assignmentDates = new Map<number, Date>();
  const claimIds = new Set(claims.map((claim) => claim.id));
  for (const job of jobs) {
    if (!claimIds.has(job.claimId)) continue;
    const assigned = claimDate(job.assignedAt, 'garage assignment date');
    const previous = assignmentDates.get(job.claimId);
    if (!previous || assigned < previous) assignmentDates.set(job.claimId, assigned);
  }
  const latestAssignment = [...assignmentDates.values()].reduce<Date | null>(
    (latest, date) => !latest || date > latest ? date : latest,
    null,
  );
  const processingMonths = latestAssignment ? Array.from({ length: 6 }, (_, index) => {
    const date = new Date(latestAssignment.getFullYear(), latestAssignment.getMonth() - 5 + index, 1);
    return {
      key: monthKey(date),
      month: date.toLocaleString('en', { month: 'short', year: 'numeric' }),
      count: 0,
      days: 0,
    };
  }) : [];

  for (const claim of claims) {
    const status = CLAIM_STATUS_LABELS[claim.status];
    const type = INCIDENT_TYPE_LABELS[claim.incidentType];
    if (!status || !type) throw new Error('Unknown claim status or incident type in claims data');
    statuses.set(status, (statuses.get(status) ?? 0) + 1);
    types.set(type, (types.get(type) ?? 0) + 1);
    if (!TERMINAL_STATUSES.has(claim.status)) pending += 1;

    const submitted = claimDate(claim.submittedAt, 'submission date');
    const submittedMonth = months.find((month) => month.key === monthKey(submitted));
    if (submittedMonth) submittedMonth.submitted += 1;

    const assigned = assignmentDates.get(claim.id);
    if (assigned) {
      const days = (assigned.getTime() - submitted.getTime()) / DAY_MS;
      if (days < 0) throw new Error('Garage assignment date precedes submission date in claims data');
      totalAssignmentDays += days;
      assignmentCount += 1;
      const assignedMonth = months.find((month) => month.key === monthKey(assigned));
      if (assignedMonth) assignedMonth.assigned += 1;
      const processingMonth = processingMonths.find((month) => month.key === monthKey(assigned));
      if (processingMonth) {
        processingMonth.count += 1;
        processingMonth.days += days;
      }
    }
  }

  return {
    totalThisMonth: months[5].submitted,
    pending,
    assignedThisMonth: months[5].assigned,
    avgProcessing: assignmentCount ? totalAssignmentDays / assignmentCount : null,
    claimsByStatus: [...statuses].map(([name, value], index) => ({ name, value, color: COLORS[index % COLORS.length] })),
    claimsByType: [...types].map(([name, value]) => ({ name, value })),
    monthlyClaims: months.map(({ month, submitted, assigned }) => ({ month, submitted, assigned })),
    processingTime: processingMonths.map(({ month, count, days }) => ({
      month,
      avgDays: count ? Math.round((days / count) * 10) / 10 : null,
    })),
  };
}
