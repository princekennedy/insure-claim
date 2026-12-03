import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./task-filters.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const filters = {};
new Function('exports', compiled)(filters);

test('claim search combines case-insensitive text, status and assignment filters', () => {
  const tasks = [
    { id: 1, claimNumber: 'CL-01', customerName: 'Ada', vehicleRegistration: 'ABC', assigneeId: null, claimStatus: 'IN_REVIEW' },
    { id: 2, claimNumber: 'CL-02', customerName: 'Ben', vehicleRegistration: 'XYZ', assigneeId: 7, assigneeName: 'Ada Officer', claimStatus: 'SUBMITTED' },
  ];
  assert.deepEqual(filters.filterClaimTasks(tasks, ' ada ', 'all', 'all').map((task) => task.id), [1, 2]);
  assert.deepEqual(filters.filterClaimTasks(tasks, 'ADA', 'assigned', 'SUBMITTED').map((task) => task.id), [2]);
  assert.deepEqual(filters.filterClaimTasks(tasks, '', 'unassigned', 'SUBMITTED'), []);
});

test('KYC search matches IDs and document details without changing the page data', () => {
  const tasks = [{ id: 42, customerName: 'Ada', fullNameOnDocument: 'Ada Lee', documentLabel: 'Passport' }];
  assert.deepEqual(filters.filterKycTasks(tasks, '42'), tasks);
  assert.deepEqual(filters.filterKycTasks(tasks, ' PASSPORT '), tasks);
  assert.deepEqual(filters.filterKycTasks(tasks, 'missing'), []);
  assert.equal(tasks.length, 1);
});

test('claim queue distinguishes a load failure from confirmed empty and filtered results', () => {
  assert.match(filters.claimQueueEmptyMessage('Network error', 0), /Unable to load/);
  assert.match(filters.claimQueueEmptyMessage('', 0), /No claim tasks/);
  assert.match(filters.claimQueueEmptyMessage('', 2), /match these filters/);
  assert.match(filters.claimQueueEmptyMessage('Network error', 2), /match these filters/);
});
