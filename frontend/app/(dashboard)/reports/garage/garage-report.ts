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
    };
  });
  const garages = new Map<number, { name: string; repairs: number; rating: number; ratingCount: number }>();
  const regionData = [
    { key: 'NORTH', name: 'North', value: 0, color: '#2563eb' },
    { key: 'CENTRAL', name: 'Central', value: 0, color: '#0d9488' },
    { key: 'SOUTHERN', name: 'Southern', value: 0, color: '#d97706' },
    { key: 'UNASSIGNED', name: 'Unassigned', value: 0, color: '#64748b' },
  ];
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

    if (job.garage.region === undefined) {
      throw new Error('Garage region is missing from the server response. Update the backend and try again.');
    }
    const region = regionData.find((item) => item.key === (job.garage.region ?? 'UNASSIGNED'));
    if (!region) throw new Error(`Unknown garage region: ${job.garage.region}`);
    region.value += 1;

  }

  const garageData = [...garages.values()].map(({ name, repairs }) => ({ name, repairs }));
  const ratings = [...garages.values()];
  const ratingCount = ratings.reduce((sum, garage) => sum + garage.ratingCount, 0);
  const avgRating = ratingCount
    ? ratings.reduce((sum, garage) => sum + garage.rating * garage.ratingCount, 0) / ratingCount
    : null;
  return {
    thisMonth,
    avgRating,
    garageData,
    regionData,
    monthlyData: months.map(({ month, repairs }) => ({
      month,
      repairs,
    })),
  };
}
