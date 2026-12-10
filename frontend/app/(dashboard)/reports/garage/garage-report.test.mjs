import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

let getRepairJobs;
const source = readFileSync(new URL('./garage-report.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const report = {};
new Function('require', 'exports', compiled)((id) => {
  if (id === '@/lib/services/garages') return { getRepairJobs: (...args) => getRepairJobs(...args) };
  throw new Error(`Unexpected import: ${id}`);
}, report);

test('loads every page of active, delivered and cancelled jobs, without duplicate jobs', async () => {
  const calls = [];
  getRepairJobs = async (page, size, garageId, status) => {
    calls.push([page, size, garageId, status]);
    if (status === undefined && page === 0) return { content: [{ id: 1 }], last: false };
    if (status === undefined) return { content: [{ id: 2 }], last: true };
    return { content: [{ id: status === 'DELIVERED' ? 2 : 3 }], last: true };
  };
  const jobs = await report.loadGarageReportJobs();
  assert.deepEqual(jobs.map((job) => job.id), [1, 2, 3]);
  assert.deepEqual(calls, [
    [0, 100, undefined, undefined],
    [0, 100, undefined, 'DELIVERED'],
    [0, 100, undefined, 'CANCELLED'],
    [1, 100, undefined, undefined],
  ]);
});

test('surfaces errors instead of showing an incomplete report', async () => {
  getRepairJobs = async (_page, _size, _garageId, status) => {
    if (status === 'DELIVERED') throw new Error('Access denied');
    return { content: [], last: true };
  };
  await assert.rejects(report.loadGarageReportJobs(), /Access denied/);
});

test('calculates assignments, regional totals and weighted ratings', () => {
  const garageA = { id: 1, name: 'Garage A', region: 'NORTH', ratingAverage: 4, ratingCount: 2 };
  const garageB = { id: 2, name: 'Garage B', region: 'SOUTHERN', ratingAverage: 5, ratingCount: 1 };
  const job = (id, garage, status, assignedAt, completedAt, turnaroundDays) => ({
    id, garage, status, assignedAt, completedAt, turnaroundDays,
  });
  const data = report.buildGarageReport([
    job(1, garageA, 'DELIVERED', '2025-12-10T12:00:00', '2026-01-03T12:00:00', 4),
    job(2, garageA, 'IN_REPAIR', '2026-01-05T12:00:00', null, null),
    job(3, garageB, 'COMPLETED', '2026-01-07T12:00:00', '2026-01-09T12:00:00', 2),
    job(4, garageB, 'CANCELLED', '2026-01-10T12:00:00', null, null),
  ], new Date(2026, 0, 15));
  assert.equal(data.thisMonth, 3);
  assert.equal(data.avgRating, 13 / 3);
  assert.deepEqual(data.garageData, [{ name: 'Garage A', repairs: 2 }, { name: 'Garage B', repairs: 2 }]);
  assert.deepEqual(data.regionData.map(({ value }) => value), [2, 0, 2, 0]);
  assert.deepEqual(data.monthlyData.slice(-2), [
    { month: 'Dec 2025', repairs: 1 },
    { month: 'Jan 2026', repairs: 3 },
  ]);
});

test('includes unmapped legacy jobs and rejects unknown region codes', () => {
  const job = { id: 1, garage: { id: 1, name: 'Legacy', region: null, ratingAverage: 0, ratingCount: 0 }, status: 'CANCELLED', assignedAt: '2026-01-10T12:00:00' };
  const data = report.buildGarageReport([job], new Date(2026, 0, 15));
  assert.deepEqual(data.regionData.map(({ value }) => value), [0, 0, 0, 1]);
  assert.throws(() => report.buildGarageReport([{ ...job, garage: { ...job.garage, region: 'INVALID' } }]), /Unknown garage region/);
  assert.throws(() => report.buildGarageReport([{ ...job, garage: { ...job.garage, region: undefined } }]), /Garage region is missing/);
});

test('reports an unavailable rating when no feedback exists', () => {
  const data = report.buildGarageReport([], new Date(2026, 0, 15));
  assert.equal(data.thisMonth, 0);
  assert.equal(data.avgRating, null);
  assert.equal(data.monthlyData.length, 6);
});
