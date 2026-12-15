import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

test('staff dashboard loads summary and shows a retryable error instead of zero totals', async (t) => {
  const states = [];
  let stateIndex = 0;
  let effect;
  let fail = true;
  let summaryCalls = 0;
  let agreedAmount = 375;
  let jobLoads = 0;
  let failJobs = false;
  const claimCalls = [];
  const previousWindow = globalThis.window;
  globalThis.window = { setTimeout: (callback) => setImmediate(callback) };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(callback) { effect = callback; },
  };
  const imports = {
    react,
    'next/link': { default: 'a' },
    '@/lib/components/ui': Object.fromEntries(['PageHeader', 'Card', 'CardHeader', 'CardTitle', 'CardContent', 'Badge', 'ProgressBar', 'EmptyState', 'Button', 'ChatbotCard', 'Alert'].map((name) => [name, name])),
    '@/lib/components/ui/login-progress-bar': { startDashboardLoading() {}, finishDashboardLoading() {} },
    '@/lib/services/auth': { getCurrentUser: async () => ({ fullName: 'Staff User', role: 'OFFICER' }) },
    '@/lib/services/claims': {
      getClaimDashboardSummary: async () => {
        summaryCalls++;
        if (fail) throw new Error('Backend unavailable');
        return { totalClaims: 7, openClaims: 3, settledClaims: 2, rejectedClaims: 1, totalClaimedAmount: 500, totalSettledAmount: 250, totalAgreedRepairAmount: agreedAmount };
      },
      getClaims: async (...args) => {
        claimCalls.push(args);
        return { content: [], totalElements: args[2] ? 4 : 7 };
      },
    },
    '@/lib/types/claim': { formatCurrency: (value) => String(value), formatDate: (value) => value },
    '../reports/garage/garage-report': { loadGarageReportJobs: async () => {
      jobLoads++;
      if (failJobs) throw new Error('Repair jobs unavailable');
      return [{ approvedAmount: 650 }];
    } },
    '../reports/financial/financial-report': { sumAgreedRepairAmounts: (jobs) => jobs[0].approvedAmount },
    '@/lib/components/ui/dashboard-welcome.module.css': { default: { welcome: 'welcome', pageHeader: 'pageHeader' } },
    './dashboard.module.css': { default: {} },
  };
  const source = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  const render = () => { stateIndex = 0; return exports.default(); };
  const find = (node, predicate) => {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const found = find(child, predicate);
      if (found) return found;
    }
  };
  const flush = () => new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
  render();
  let cleanup = effect();
  await flush();
  let tree = render();
  assert.equal(find(tree, (node) => node.type === 'Alert').props.children, 'Backend unavailable');
  assert.equal(find(tree, (node) => node.props?.title === 'Total Claims'), undefined);
  find(tree, (node) => node.type === 'Button').props.onClick();
  cleanup();
  fail = false;
  render();
  cleanup = effect();
  await flush();
  tree = render();
  assert.equal(summaryCalls, 2);
  const welcome = find(tree, (node) => node.props?.className === 'welcome');
  const header = find(welcome, (node) => node.type === 'PageHeader');
  assert.equal(header.props.className, 'pageHeader');
  assert.equal(header.props.title, 'Welcome back, Staff');
  assert.equal(header.props.description, 'A clear view of claims and financial information.');
  assert.equal(find(tree, (node) => node.props?.title === 'Total Claims').props.value, 7);
  assert.equal(find(tree, (node) => node.props?.title === 'Open Claims').props.value, 3);
  assert.equal(find(tree, (node) => node.props?.title === 'Accepted').props.value, 4);
  assert.equal(find(tree, (node) => node.props?.title === 'Settled'), undefined);
  assert.deepEqual(claimCalls[1], [0, 1, { status: [
    'APPROVED', 'GARAGE_ASSIGNED', 'IN_REPAIR', 'READY_FOR_PICKUP', 'SETTLED', 'CLOSED',
  ] }]);
  assert.ok(find(tree, (node) => node.props?.children === 'Total Agreed Repair Amount'));
  assert.ok(find(tree, (node) => node.props?.children === '375'));
  assert.equal(find(tree, (node) => node.props?.children === 'Total Settled'), undefined);
  assert.equal(find(tree, (node) => node.props?.children === 'Total Claimed'), undefined);
  assert.equal(jobLoads, 0);
  cleanup();

  agreedAmount = undefined;
  render();
  cleanup = effect();
  await flush();
  tree = render();
  assert.ok(find(tree, (node) => node.props?.children === '650'));
  assert.equal(jobLoads, 1);
  cleanup();

  failJobs = true;
  render();
  cleanup = effect();
  await flush();
  tree = render();
  assert.equal(find(tree, (node) => node.type === 'Alert').props.children, 'Repair jobs unavailable');
  cleanup();
});
