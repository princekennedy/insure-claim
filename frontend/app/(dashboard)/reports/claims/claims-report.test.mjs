import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

let getClaims;
let loadGarageReportJobs;
function compile(path, require) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(require, exports);
  return exports;
}
const types = compile('../../../../lib/types/claim.ts', () => { throw new Error('Unexpected import'); });
const report = compile('./claims-report.ts', (id) => {
  if (id === '@/lib/services/claims') return { getClaims: (...args) => getClaims(...args) };
  if (id === '@/lib/types/claim') return types;
  if (id === '../garage/garage-report') return { loadGarageReportJobs: () => loadGarageReportJobs() };
  throw new Error(`Unexpected import: ${id}`);
});

test('loads every page and propagates errors instead of showing partial results', async () => {
  const calls = [];
  getClaims = async (page, size) => {
    calls.push([page, size]);
    return { content: [{ id: page }], last: page === 1 };
  };
  loadGarageReportJobs = async () => [{ claimId: 1 }];
  assert.deepEqual(await report.loadClaimsReport(), { claims: [{ id: 0 }, { id: 1 }], jobs: [{ claimId: 1 }] });
  assert.deepEqual(calls, [[0, 100], [1, 100]]);
  getClaims = async (page) => {
    if (page === 1) throw new Error('Access denied');
    return { content: [], last: false };
  };
  await assert.rejects(report.loadClaimsReport(), /Access denied/);
  getClaims = async () => ({ content: [], last: true });
  loadGarageReportJobs = async () => { throw new Error('Jobs unavailable'); };
  await assert.rejects(report.loadClaimsReport(), /Jobs unavailable/);
});

test('calculates submission and first garage assignment dates independently', () => {
  const claims = [
    { id: 1, status: 'CLOSED', incidentType: 'ACCIDENT', submittedAt: '2025-12-01T12:00:00' },
    { id: 2, status: 'GARAGE_ASSIGNED', incidentType: 'THEFT', submittedAt: '2026-01-02T12:00:00' },
    { id: 3, status: 'GARAGE_ASSIGNED', incidentType: 'ACCIDENT', submittedAt: '2026-01-05T12:00:00' },
    { id: 4, status: 'UNDER_REVIEW', incidentType: 'FIRE', submittedAt: '2026-01-06T12:00:00' },
    { id: 5, status: 'REJECTED', incidentType: 'FIRE', submittedAt: '2025-11-06T12:00:00' },
  ];
  const jobs = [
    { claimId: 1, assignedAt: '2026-01-03T12:00:00', status: 'CANCELLED' },
    { claimId: 2, assignedAt: '2026-01-08T12:00:00' },
    { claimId: 2, assignedAt: '2026-01-04T12:00:00' },
    { claimId: 99, assignedAt: 'invalid' },
  ];
  const data = report.buildClaimsReport(claims, jobs, new Date(2026, 0, 15));
  assert.equal(data.totalThisMonth, 3);
  assert.equal(data.assignedThisMonth, 2);
  assert.equal(data.pending, 1);
  assert.equal(data.avgProcessing, 17.5);
  assert.deepEqual(data.monthlyClaims.slice(-2), [
    { month: 'Dec 2025', submitted: 1, assigned: 0 },
    { month: 'Jan 2026', submitted: 3, assigned: 2 },
  ]);
  assert.deepEqual(data.processingTime.slice(-2), [
    { month: 'Dec 2025', avgDays: null },
    { month: 'Jan 2026', avgDays: 17.5 },
  ]);
  assert.deepEqual(data.claimsByType, [
    { name: 'Accident', value: 2 }, { name: 'Theft', value: 1 }, { name: 'Fire', value: 2 },
  ]);
  assert.deepEqual(data.claimsByStatus.map(({ name, value }) => ({ name, value })), [
    { name: 'Closed', value: 1 }, { name: 'Garage assigned', value: 2 },
    { name: 'Under review', value: 1 }, { name: 'Rejected', value: 1 },
  ]);
});

test('represents missing assignments and rejects invalid data', () => {
  const data = report.buildClaimsReport([], [], new Date(2026, 0, 15));
  assert.equal(data.avgProcessing, null);
  assert.equal(data.assignedThisMonth, 0);
  assert.equal(data.processingTime.length, 0);
  const claim = { id: 1, status: 'GARAGE_ASSIGNED', incidentType: 'FIRE', submittedAt: '2026-01-02T12:00:00' };
  const jobs = [{ claimId: 1, assignedAt: '2026-01-01T12:00:00' }];
  assert.throws(() => report.buildClaimsReport([claim], jobs), /precedes submission/);
  assert.throws(() => report.buildClaimsReport([claim], [{ ...jobs[0], assignedAt: 'bad' }]), /Invalid garage assignment date/);
  assert.throws(() => report.buildClaimsReport([{ ...claim, submittedAt: 'bad' }], []), /Invalid submission date/);
  assert.throws(() => report.buildClaimsReport([{ ...claim, status: 'UNKNOWN' }], []), /Unknown claim status/);
});

test('shows an isolated historical assignment even when the current six months are empty', () => {
  const claims = [{ id: 1, status: 'GARAGE_ASSIGNED', incidentType: 'FIRE', submittedAt: '2024-01-02T12:00:00' }];
  const jobs = [{ claimId: 1, assignedAt: '2024-01-02T12:00:00' }];
  const data = report.buildClaimsReport(claims, jobs, new Date(2026, 0, 15));
  assert.equal(data.avgProcessing, 0);
  assert.equal(data.assignedThisMonth, 0);
  assert.equal(data.processingTime.length, 6);
  assert.deepEqual(data.processingTime.slice(-2), [
    { month: 'Dec 2023', avgDays: null },
    { month: 'Jan 2024', avgDays: 0 },
  ]);
});
