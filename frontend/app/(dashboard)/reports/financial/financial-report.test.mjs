import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./financial-report.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const report = {};
new Function('require', 'exports', compiled)((id) => {
  if (id === '../claims/claims-report') return { loadClaimsReport: async () => ({ claims: [], jobs: [] }) };
  throw new Error(`Unexpected import: ${id}`);
}, report);

test('calculates 10% excess and insurer share from each agreed repair amount', () => {
  const claims = [
    { id: 1, excessAmount: 10.1 },
    { id: 2, excessAmount: 100 },
    { id: 3, excessAmount: 5 },
    { id: 4, excessAmount: 0 },
  ];
  const garageA = { id: 1, name: 'Garage A' };
  const garageB = { id: 2, name: 'Garage B' };
  const jobs = [
    { claimId: 1, status: 'ASSIGNED', approvedAmount: 50.2, assignedAt: '2026-01-05T12:00:00', garage: garageA },
    { claimId: 2, status: 'DELIVERED', approvedAmount: 30, assignedAt: '2025-12-05T12:00:00', garage: garageA },
    { claimId: 3, status: 'CANCELLED', approvedAmount: 500, assignedAt: '2026-01-06T12:00:00', garage: garageB },
    { claimId: 4, status: 'ASSIGNED', approvedAmount: null, assignedAt: '2026-01-06T12:00:00', garage: garageB },
  ];
  const result = report.buildFinancialReport(claims, jobs, new Date(2026, 0, 15));
  assert.equal(result.agreed, 80.2);
  assert.equal(result.excess, 8.02);
  assert.equal(result.insurer, 72.18);
  assert.equal(result.missingAmounts, 1);
  assert.deepEqual(result.monthly.slice(-2), [
    { month: 'Dec 2025', agreed: 30, excess: 3, insurer: 27 },
    { month: 'Jan 2026', agreed: 50.2, excess: 5.02, insurer: 45.18 },
  ]);
  assert.deepEqual(result.garages, [
    { id: 1, name: 'Garage A', jobs: 2, agreed: 80.2, excess: 8.02, insurer: 72.18 },
  ]);
});

test('surfaces incomplete or invalid data rather than fabricating financial figures', () => {
  const claim = { id: 1, excessAmount: 5 };
  const job = { claimId: 1, referenceCode: 'JOB-1', status: 'ASSIGNED', approvedAmount: 10, assignedAt: '2026-01-05T12:00:00', garage: { id: 1, name: 'Garage' } };
  assert.throws(() => report.buildFinancialReport([], [job]), /Claim for repair job JOB-1 is missing/);
  assert.throws(() => report.buildFinancialReport([claim], [{ ...job, approvedAmount: -1 }]), /Invalid approved repair amount/);
  assert.throws(() => report.buildFinancialReport([claim], [{ ...job, assignedAt: 'bad' }]), /Invalid garage assignment date/);
  const empty = report.buildFinancialReport([], []);
  assert.equal(empty.agreed, 0);
  assert.equal(empty.excess, 0);
  assert.equal(empty.insurer, 0);
});

test('rounds excess to the nearest tambala for each job before summing', () => {
  const claims = [{ id: 1 }, { id: 2 }];
  const garage = { id: 1, name: 'Garage' };
  const jobs = claims.map(({ id }) => ({
    claimId: id, status: 'ASSIGNED', approvedAmount: 0.05, assignedAt: '2026-01-05T12:00:00', garage,
  }));
  const result = report.buildFinancialReport(claims, jobs);
  assert.equal(result.agreed, 0.1);
  assert.equal(result.excess, 0.02);
  assert.equal(result.insurer, 0.08);
});

test('sums approved amounts for non-cancelled jobs, including delivered jobs', () => {
  const jobs = [
    { status: 'ASSIGNED', approvedAmount: 0.05 },
    { status: 'DELIVERED', approvedAmount: 10.1 },
    { status: 'CANCELLED', approvedAmount: 200 },
    { status: 'IN_REPAIR', approvedAmount: null },
  ];
  assert.equal(report.sumAgreedRepairAmounts(jobs), 10.15);
  assert.equal(report.sumAgreedRepairAmounts([]), 0);
  assert.throws(() => report.sumAgreedRepairAmounts([{ status: 'ASSIGNED', approvedAmount: -1 }]), /Invalid approved repair amount/);
});
