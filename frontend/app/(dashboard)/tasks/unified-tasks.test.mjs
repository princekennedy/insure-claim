import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./unified-tasks.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const helpers = {};
new Function('exports', compiled)(helpers);

function kyc(id, name = `Person ${id}`) {
  return { id, customerName: name, fullNameOnDocument: name, documentLabel: 'Passport', status: 'PENDING' };
}
function claim(id, assigneeId = null) {
  return { id, claimNumber: `CL-${id}`, customerName: `Person ${id}`, vehicleRegistration: `CAR-${id}`, assigneeId, claimStatus: 'PENDING' };
}

test('a same-count queue change cannot mix different KYC responses', async () => {
  let queue = Array.from({ length: 200 }, (_, id) => kyc(id));
  let calls = 0;
  const load = () => helpers.loadTaskSources(false, async () => [], async () => {
    calls++;
    const snapshot = [...queue];
    queue = [...queue.slice(1), kyc(200)];
    return snapshot;
  });
  const first = await load();
  assert.equal(calls, 1);
  assert.deepEqual(first.kyc.map((task) => task.id), Array.from({ length: 200 }, (_, id) => id));
  assert.deepEqual((await load()).kyc.map((task) => task.id), Array.from({ length: 200 }, (_, id) => id + 1));
});

test('filters both types before paginating, with type-specific status and claim assignment', () => {
  const rows = [
    ...Array.from({ length: 11 }, (_, i) => ({ type: 'Claim', task: claim(i, i === 1 ? 7 : null) })),
    ...Array.from({ length: 12 }, (_, i) => ({ type: 'KYC', task: kyc(i, i === 11 ? 'Alice' : `Person ${i}`) })),
  ];
  assert.equal(helpers.filterUnifiedTasks(rows, 'alice', 'all', 'all', 'all')[0].task.id, 11);
  assert.equal(helpers.filterUnifiedTasks(rows, 'person 1', 'all', 'all', 'all').length, 4);
  assert.equal(helpers.filterUnifiedTasks(rows, '', 'all', 'KYC:PENDING', 'all').length, 12);
  assert.equal(helpers.filterUnifiedTasks(rows, '', 'all', 'Claim:PENDING', 'assigned').length, 1);
  assert.equal(helpers.filterUnifiedTasks(rows, '', 'KYC', 'all', 'unassigned').length, 0);
  const all = helpers.filterUnifiedTasks(rows, '', 'all', 'all', 'all');
  assert.equal(helpers.paginateTasks(all, 1, 10).visible.length, 10);
  assert.equal(helpers.paginateTasks(all, 99, 10).currentPage, 2);
  assert.equal(helpers.paginateTasks(all, 99, 10).visible.length, 3);
});

test('finds KYC tasks by assigned reviewer', () => {
  const rows = [{ type: 'KYC', task: { ...kyc(42), assigneeId: 7, assigneeName: 'Ada Officer' } }];
  assert.deepEqual(helpers.filterUnifiedTasks(rows, 'ada officer', 'all', 'all', 'all'), rows);
});

test('reports partial failures without hiding available tasks and skips unauthorized claims', async () => {
  const claimRows = [claim(1)];
  const kycRows = [kyc(2)];
  const partial = await helpers.loadTaskSources(true, async () => claimRows, async () => { throw new Error('KYC offline'); });
  assert.deepEqual(partial.claims, claimRows);
  assert.deepEqual(partial.kyc, []);
  assert.equal(partial.kycError, 'KYC offline');
  const inverse = await helpers.loadTaskSources(true, async () => { throw new Error('Claims offline'); }, async () => kycRows);
  assert.deepEqual(inverse.kyc, kycRows);
  assert.equal(inverse.claimError, 'Claims offline');
  let called = false;
  const restricted = await helpers.loadTaskSources(false, async () => { called = true; return claimRows; }, async () => kycRows);
  assert.equal(called, false);
  assert.deepEqual(restricted.claims, []);
  assert.deepEqual(restricted.kyc, kycRows);
});

test('publishes the available source while the other source remains pending', async () => {
  let finishKyc;
  const kycPending = new Promise((resolve) => { finishKyc = resolve; });
  const settled = [];
  let claimPublished;
  const claimReady = new Promise((resolve) => { claimPublished = resolve; });
  const request = helpers.loadTaskSources(true, async () => [claim(1)], () => kycPending, (source) => {
    settled.push(source);
    if (source.source === 'Claim') claimPublished();
  });
  await claimReady;
  assert.deepEqual(settled.map((item) => item.source), ['Claim']);
  finishKyc([kyc(2)]);
  await request;
  assert.deepEqual(settled.map((item) => item.source), ['Claim', 'KYC']);
});

test('KYC notification destination selects KYC even with more than a page of claims', () => {
  const rows = [
    ...Array.from({ length: 15 }, (_, id) => ({ type: 'Claim', task: claim(id) })),
    { type: 'KYC', task: kyc(42) },
  ];
  assert.equal(helpers.isKycReviewDestination('#kyc-review'), true);
  assert.equal(helpers.isKycReviewDestination(''), false);
  const type = helpers.isKycReviewDestination('#kyc-review') ? 'KYC' : 'all';
  const filtered = helpers.filterUnifiedTasks(rows, '', type, 'all', 'all');
  assert.deepEqual(helpers.paginateTasks(filtered, 0, 10).visible.map((row) => row.type), ['KYC']);
});
