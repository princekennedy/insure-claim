import { getRepairJobs } from '@/lib/services/garages';
import type { RepairJobResponse } from '@/lib/types';

const PAGE_SIZE = 100;

export async function loadGarageReportJobs(): Promise<RepairJobResponse[]> {
  const groups = await Promise.all(
    [undefined, 'DELIVERED', 'CANCELLED'].map(async (status) => {
      const jobs: RepairJobResponse[] = [];
      let page = 0;
      while (true) {
        const response = await getRepairJobs(page, PAGE_SIZE, undefined, status);
        jobs.push(...response.content);
        if (response.last) return jobs;
        page += 1;
      }
    }),
  );
  return [...new Map(groups.flat().map((job) => [job.id, job])).values()];
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function buildGarageReport(jobs: RepairJobResponse[], now = new Date()) {
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      key: monthKey(date),
      month: date.toLocaleString('en', { month: 'short', year: 'numeric' }),
      repairs: 0,
      durations: [] as number[],
    };
  });
  const garages = new Map<number, { name: string; repairs: number; rating: number; ratingCount: number }>();
  const statusData = [
    { name: 'Pending', value: 0, color: '#6366f1' },
    { name: 'In Progress', value: 0, color: '#f59e0b' },
    { name: 'Completed', value: 0, color: '#10b981' },
    { name: 'Cancelled', value: 0, color: '#ef4444' },
  ];
  const durations: number[] = [];
  let thisMonth = 0;

  for (const job of jobs) {
    const existing = garages.get(job.garage.id);
    if (existing) existing.repairs += 1;
    else garages.set(job.garage.id, {
      name: job.garage.name,
      repairs: 1,
      rating: job.garage.ratingAverage,
      ratingCount: job.garage.ratingCount,
    });

    const assigned = new Date(job.assignedAt);
    const assignedMonth = monthKey(assigned);
    if (assignedMonth === monthKey(now)) thisMonth += 1;
    const assignedBucket = months.find((month) => month.key === assignedMonth);
    if (assignedBucket) assignedBucket.repairs += 1;

    const statusIndex = job.status === 'CANCELLED' ? 3
      : job.status === 'COMPLETED' || job.status === 'DELIVERED' ? 2
        : job.status === 'ASSIGNED' || job.status === 'ACCEPTED' ? 0 : 1;
    statusData[statusIndex].value += 1;

    if (job.status !== 'CANCELLED' && job.completedAt && job.turnaroundDays != null) {
      durations.push(job.turnaroundDays);
      const completedKey = monthKey(new Date(job.completedAt));
      const completedMonth = months.find((month) => month.key === completedKey);
      if (completedMonth) completedMonth.durations.push(job.turnaroundDays);
    }
  }

  const garageData = [...garages.values()].map(({ name, repairs }) => ({ name, repairs }));
  const ratings = [...garages.values()];
  const ratingCount = ratings.reduce((sum, garage) => sum + garage.ratingCount, 0);
  const avgRating = ratingCount
    ? ratings.reduce((sum, garage) => sum + garage.rating * garage.ratingCount, 0) / ratingCount
    : null;
  return {
    thisMonth,
    avgTime: average(durations),
    avgRating,
    garageData,
    statusData,
    monthlyData: months.map(({ month, repairs, durations: monthDurations }) => ({
      month,
      repairs,
      avgTime: average(monthDurations),
    })),
  };
}
