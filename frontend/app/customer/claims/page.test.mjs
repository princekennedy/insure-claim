import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

function compile(url, imports = {}) {
  const source = readFileSync(new URL(url, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id in imports) return imports[id];
    if (id === 'react/jsx-runtime') return require(id);
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  return exports;
}

function statusCell(approvedAmount, omitted = false, status = 'SUBMITTED', garageName = null, progressPercent = 15) {
  const claim = {
    id: 1, claimNumber: 'CLM-1', status, incidentType: 'ACCIDENT',
    vehicleRegistration: 'ABC', vehicleLabel: 'Vehicle', submittedAt: '2026-01-01',
    garageName, progressPercent,
  };
  if (!omitted) claim.approvedAmount = approvedAmount;
  let stateIndex = 0;
  const pushes = [];
  const react = {
    useState(initial) {
      return [stateIndex++ === 0 ? [claim] : typeof initial === 'function' ? initial() : initial, () => {}];
    },
    useEffect() {},
  };
  const types = compile('../../../lib/types/claim.ts');
  const page = compile('./page.tsx', {
    react,
    'next/navigation': { useRouter: () => ({ push: (path) => pushes.push(path) }) },
    '@/lib/components/ui': Object.fromEntries(
      ['Badge', 'Button', 'Dialog', 'EmptyState', 'PageHeader', 'PageLoader', 'ProgressBar'].map((name) => [name, name]),
    ),
    '@/lib/components/claims/claim-submission-form': { ClaimSubmissionForm: 'ClaimSubmissionForm' },
    '@/lib/services/claims': {},
    '@/lib/types/claim': types,
    './claims.module.css': { default: { statusCell: 'statusCell' } },
  });
  const find = (node) => {
    if (!node || typeof node !== 'object') return undefined;
    if (node.props?.className === 'statusCell') return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const result = find(child);
      if (result) return result;
    }
  };
  const tree = page.default();
  const progress = (node) => {
    if (!node || typeof node !== 'object') return undefined;
    if (node.type === 'ProgressBar') return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const result = progress(child);
      if (result) return result;
    }
  };
  return { cell: find(tree), progress: progress(tree), pushes };
}

test('only shows an approved amount when one is present', () => {
  for (const [amount, omitted] of [[null, false], [undefined, true]]) {
    assert.equal(statusCell(amount, omitted).cell.props.children[1], false);
  }
  const amount = statusCell(100).cell.props.children[1];
  assert.equal(amount.type, 'span');
  assert.match(amount.props.children.join(''), /100.*approved/);
});

test('preserves legacy repair statuses and offers garage rating after assignment', () => {
  const inRepair = statusCell(null, false, 'IN_REPAIR');
  assert.equal(inRepair.cell.props.children[0].props.children, 'Repair in progress');
  assert.equal(inRepair.cell.props.children[1], false);

  const settled = statusCell(null, false, 'SETTLED', 'Panel Garage');
  const rateButton = settled.cell.props.children.find((child) => child?.type === 'Button');
  assert.equal(rateButton.props.children, 'Rate garage');
  rateButton.props.onClick();
  assert.deepEqual(settled.pushes, ['/customer/feedback?claimId=1']);

  const assigned = statusCell(null, false, 'GARAGE_ASSIGNED', 'Panel Garage', 100);
  const assignedRateButton = assigned.cell.props.children.find((child) => child?.type === 'Button');
  assert.equal(assigned.progress.props.value, 100);
  assert.equal(assignedRateButton.props.children, 'Rate garage');
});

test('shows the progress percentage supplied for the claim status', () => {
  const claim = statusCell(null, false, 'IN_REPAIR', null, 87);
  assert.equal(claim.progress.props.value, 87);
});
