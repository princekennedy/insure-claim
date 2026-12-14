import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const policies = [
  { id: 1, policyNumber: 'POL-123', insurerName: 'Acme Cover', productCode: 'MOTOR_COMPREHENSIVE', status: 'ACTIVE', vehicle: { registrationNumber: 'KAA 123', make: 'Toyota', model: 'Corolla', year: 2020 }, premiumAmount: 100, startDate: '2026-01-01', endDate: '2026-12-31', isCurrentlyValid: true },
  { id: 2, policyNumber: 'POL-456', insurerName: 'Other', productCode: 'THIRD_PARTY', status: 'EXPIRED', vehicle: { registrationNumber: 'KBB 456', make: 'Honda', model: 'Fit', year: 2019 }, premiumAmount: 200, startDate: '2025-01-01', endDate: '2025-12-31', isCurrentlyValid: false },
];

function setup(getPolicies) {
  const state = [];
  let index = 0;
  let effect;
  const react = {
    useState(initial) {
      const current = index++;
      if (!(current in state)) state[current] = initial;
      return [state[current], (value) => { state[current] = typeof value === 'function' ? value(state[current]) : value; }];
    },
    useEffect(callback) { effect = callback; },
  };
  const source = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const imports = {
    react,
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@/lib/components/ui': Object.fromEntries(['Badge', 'EmptyState', 'PageHeader', 'PageLoader'].map((name) => [name, name])),
    '@/lib/services/policies': { getPolicies },
    '@/lib/types/claim': { formatCurrency: String, formatDate: String },
    '@/lib/types/policy': { POLICY_STATUS_LABELS: { ACTIVE: 'Active', EXPIRED: 'Expired', CANCELLED: 'Cancelled', LAPSED: 'Lapsed' } },
    './policies.module.css': { default: {} },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  return {
    render() { index = 0; return exports.default(); },
    load() { effect(); },
  };
}

function findAll(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...findAll(node.props?.children, predicate)];
}
const find = (tree, predicate) => findAll(tree, predicate)[0];
const rows = (tree) => findAll(tree, (node) => node.type === 'article');

async function loadedPage(result) {
  const app = setup(() => result);
  assert.equal(app.render().type, 'PageLoader');
  app.load();
  await new Promise((resolve) => setImmediate(resolve));
  return app;
}

test('searches policies locally and combines search with status', async () => {
  const app = await loadedPage(Promise.resolve(policies));
  let tree = app.render();
  assert.equal(rows(tree).length, 2);
  for (const term of ['pol-123', 'ACME', 'motor comprehensive', 'kaa 123', 'toyota corolla', '2020']) {
    find(tree, (node) => node.props?.id === 'policy-search').props.onChange({ target: { value: ` ${term} ` } });
    tree = app.render();
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
    tree = app.render();
    assert.equal(rows(tree).length, 1, term);
    assert.equal(rows(tree)[0].key, '1');
  }
  find(tree, (node) => node.props?.id === 'policy-status').props.onChange({ target: { value: 'EXPIRED' } });
  tree = app.render();
  assert.equal(rows(tree).length, 0);
  assert.equal(find(tree, (node) => node.type === 'EmptyState').props.title, 'No matching policies');
  assert.deepEqual(find(tree, (node) => node.props?.['aria-live'] === 'polite').props.children, ['Showing ', 0, ' of ', 2, ' policies']);
});

test('distinguishes a failed request from an empty successful result', async () => {
  const failed = await loadedPage(Promise.reject(new Error('Service unavailable')));
  const failedTree = failed.render();
  assert.equal(find(failedTree, (node) => node.props?.role === 'alert').props.children, 'Service unavailable');
  assert.equal(find(failedTree, (node) => node.type === 'EmptyState'), undefined);
  const empty = await loadedPage(Promise.resolve([]));
  assert.equal(find(empty.render(), (node) => node.type === 'EmptyState').props.title, 'No policies found');
});
