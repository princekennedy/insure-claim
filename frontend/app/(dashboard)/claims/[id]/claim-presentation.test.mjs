import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./claim-presentation.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const presentation = {};
new Function('require', 'exports', compiled)((id) => {
  if (id === '@/lib/types/claim') {
    return { CLAIM_STATUS_LABELS: { UNDER_REVIEW: 'Under review' }, CLAIM_STATUS_PROGRESS: { UNDER_REVIEW: 40 } };
  }
  throw new Error(`Unexpected import: ${id}`);
}, presentation);

test('hides fraud screening and puts approval before rejection without adding transitions', () => {
  const stages = ['FRAUD_CHECK', 'REJECTED', 'APPROVED', 'GARAGE_ASSIGNED', 'WITHDRAWN'].map((status) => ({ status, label: status }));
  assert.deepEqual(presentation.visibleNextStages(stages).map((stage) => stage.status), ['APPROVED', 'REJECTED', 'WITHDRAWN']);
  assert.deepEqual(presentation.visibleNextStages([{ status: 'REJECTED', label: 'Rejected' }]), [{ status: 'REJECTED', label: 'Rejected' }]);
  assert.equal(stages.length, 5);
});

test('represents existing fraud screening as under review and hides its timeline entry', () => {
  assert.deepEqual(presentation.visibleClaimProgress('FRAUD_CHECK', 'Fraud screening', 50), { label: 'Under review', percent: 40 });
  assert.deepEqual(presentation.visibleClaimProgress('APPROVED', 'Approved', 62), { label: 'Approved', percent: 62 });
  const timeline = [
    { toStatus: 'UNDER_REVIEW', isCurrent: false },
    { toStatus: 'FRAUD_CHECK', isCurrent: true },
  ];
  assert.deepEqual(presentation.visibleClaimTimeline(timeline), [{ toStatus: 'UNDER_REVIEW', isCurrent: true }]);
  assert.deepEqual(presentation.visibleClaimTimeline([{ toStatus: 'FRAUD_CHECK', isCurrent: true }]), []);
});
