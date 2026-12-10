import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const empty = { query: '', status: '', from: '', to: '' };
const flush = () => new Promise((resolve) => setImmediate(resolve));
const claim = (id) => ({
  id, claimNumber: `CLM-${id}`, incidentType: 'ACCIDENT', status: 'SUBMITTED',
  statusLabel: 'Submitted', vehicleRegistration: 'ABC', submittedAt: '2026-01-01',
  estimatedAmount: null, approvedAmount: null, progressPercent: 10, garageName: null,
});
const response = (ids, total = ids.length, last = true) => ({
  content: ids.map(claim), totalElements: total, last,
});

function setup() {
  const states = [];
  const requests = [];
  let index = 0;
  let effect;
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (value) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
    },
    useRef(initial) {
      const i = index++;
      if (!(i in states)) states[i] = { current: initial };
      return states[i];
    },
    useCallback(callback) { return callback; },
    useEffect(callback) { effect = callback; },
  };
  const imports = {
    react,
    'next/link': { default: 'Link' },
    '@/lib/components/ui': Object.fromEntries(['Alert', 'PageHeader', 'Card', 'Badge', 'ProgressBar', 'EmptyState', 'Button'].map((name) => [name, name])),
    '@/lib/services/claims': {
      getClaims: (page, size, filters) => new Promise((resolve, reject) => requests.push({ page, size, filters, resolve, reject })),
    },
    '@/lib/types/claim': { CLAIM_STATUS_LABELS: { SUBMITTED: 'Submitted' }, formatCurrency: String, formatDateTime: String },
    './claims.module.css': { default: {} },
  };
  const source = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  const render = () => { index = 0; return exports.default(); };
  const find = (node, predicate) => {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const found = find(child, predicate);
      if (found) return found;
    }
  };
  const byId = (id) => find(render(), (node) => node.props?.id === id);
  const button = (text) => find(render(), (node) => node.type === 'Button' && node.props.children === text);
  const change = (id, value) => byId(id).props.onChange({ target: { value } });
  const submit = () => find(render(), (node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  render();
  const cleanup = effect();
  return { requests, render, find, byId, button, change, submit, cleanup };
}

test('filters and pagination query the server once per page; reset starts at page zero', async () => {
  const ui = setup();
  await flush();
  assert.deepEqual(ui.requests[0].filters, empty);
  ui.requests[0].resolve(response([1], 2, false));
  await flush();
  ui.change('claim-query', '  ABC  ');
  ui.change('claim-status', 'SUBMITTED');
  ui.change('incident-from', '2020-01-01');
  ui.change('incident-to', '2020-12-31');
  ui.submit();
  assert.deepEqual(ui.requests[1].filters, { query: 'ABC', status: 'SUBMITTED', from: '2020-01-01', to: '2020-12-31' });
  assert.equal(ui.requests[1].page, 0);
  ui.requests[1].resolve(response([2], 3, false));
  await flush();
  const loadMore = ui.button('Load More');
  loadMore.props.onClick();
  loadMore.props.onClick();
  assert.equal(ui.requests.length, 3);
  assert.equal(ui.requests[2].page, 1);
  assert.deepEqual(ui.requests[2].filters, ui.requests[1].filters);
  ui.requests[2].resolve(response([3], 3, true));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/2'));
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/3'));
  assert.ok(ui.find(ui.render(), (node) => node.props?.children === '3 matching claims · 2 shown'));
  ui.button('Reset').props.onClick();
  assert.equal(ui.requests[3].page, 0);
  assert.deepEqual(ui.requests[3].filters, empty);
  ui.cleanup();
});

test('invalid ranges do not search; empty matches and failed page retry retain data and filters', async () => {
  const ui = setup();
  await flush();
  ui.requests[0].resolve(response([1], 2, false));
  await flush();
  ui.change('incident-from', '2022-01-02');
  ui.change('incident-to', '2022-01-01');
  ui.submit();
  assert.equal(ui.requests.length, 1);
  assert.ok(ui.find(ui.render(), (node) => node.props?.id === 'date-error'));
  ui.change('incident-to', '2022-01-02');
  ui.submit();
  ui.requests[1].resolve(response([], 0));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.title === 'No matching claims'));
  ui.button('Reset').props.onClick();
  ui.requests[2].resolve(response([1], 2, false));
  await flush();
  ui.button('Load More').props.onClick();
  ui.requests[3].reject(new Error('Network failed'));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.type === 'Alert'));
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/1'));
  ui.button('Try again').props.onClick();
  assert.equal(ui.requests[4].page, 1);
  assert.deepEqual(ui.requests[4].filters, empty);
  ui.requests[4].resolve(response([2], 2));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/2'));
  ui.cleanup();
});

test('superseded searches and unmounted responses cannot replace current results', async () => {
  const ui = setup();
  await flush();
  ui.change('claim-query', 'old');
  ui.submit();
  ui.change('claim-query', 'new');
  ui.submit();
  ui.requests[2].resolve(response([3]));
  await flush();
  ui.requests[1].resolve(response([2]));
  ui.requests[0].reject(new Error('stale failure'));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/3'));
  assert.equal(ui.find(ui.render(), (node) => node.props?.href === '/claims/2'), undefined);
  assert.equal(ui.find(ui.render(), (node) => node.type === 'Alert'), undefined);
  ui.change('claim-query', 'after');
  ui.submit();
  ui.cleanup();
  ui.requests[3].resolve(response([4]));
  await flush();
  assert.equal(ui.find(ui.render(), (node) => node.props?.href === '/claims/4'), undefined);
});

test('failed searches retain prior results and retry the applied filter without flashing empty state', async () => {
  const ui = setup();
  await flush();
  assert.equal(ui.find(ui.render(), (node) => node.type === 'EmptyState'), undefined);
  ui.requests[0].reject(new Error('Initial failure'));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.type === 'Alert'));
  assert.equal(ui.find(ui.render(), (node) => node.type === 'EmptyState'), undefined);
  ui.button('Try again').props.onClick();
  ui.requests[1].resolve(response([1]));
  await flush();
  ui.change('claim-query', 'older');
  ui.submit();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/1'));
  assert.equal(ui.find(ui.render(), (node) => node.type === 'EmptyState'), undefined);
  ui.requests[2].reject(new Error('Search failed'));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/1'));
  assert.ok(ui.find(ui.render(), (node) => node.type === 'Alert'));
  ui.button('Try again').props.onClick();
  assert.equal(ui.requests[3].page, 0);
  assert.equal(ui.requests[3].filters.query, 'older');
  ui.requests[3].resolve(response([2]));
  await flush();
  assert.ok(ui.find(ui.render(), (node) => node.props?.href === '/claims/2'));
  assert.equal(ui.find(ui.render(), (node) => node.props?.href === '/claims/1'), undefined);
  ui.cleanup();
});
