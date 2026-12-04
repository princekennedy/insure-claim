import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

test('bell shows live claim activity, empty state and errors', async (t) => {
  const states = [];
  let stateIndex = 0;
  const effects = [];
  let interval;
  let focus;
  const oldWindow = globalThis.window;
  globalThis.window = {
    setInterval(callback, delay) { assert.equal(delay, 30000); interval = callback; return 1; },
    clearInterval() {},
    addEventListener(name, callback) { if (name === 'focus') focus = callback; },
    removeEventListener() {},
  };
  t.after(() => { if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow; });

  let response = [];
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(effect) { effects.push(effect); },
    useRef() { return { current: null }; },
  };
  const imports = {
    react,
    'next/link': { default: 'a' },
    'next/navigation': { usePathname: () => '/customer/dashboard', useRouter: () => ({}) },
    '../ui/avatar': { Avatar: 'avatar' },
    '../ui/button': { Button: 'button' },
    '../ui/dialog': { Dialog: 'dialog' },
    '../../services/auth': { getCurrentUser: async () => ({ fullName: 'Customer' }) },
    '../../services/customer-activity': { getRecentClaimActivity: async () => {
      if (response instanceof Error) throw response;
      return response;
    } },
    '../../types/claim': { formatDate: (date) => date },
    './app-layout.module.css': { default: {} },
  };
  const source = readFileSync(new URL('./customer-layout.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  const render = () => { stateIndex = 0; effects.length = 0; return exports.CustomerLayout({ children: null }); };
  const find = (node, predicate) => {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const found = find(child, predicate);
      if (found) return found;
    }
  };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  let tree = render();
  const cleanups = effects.map((effect) => effect());
  await flush();
  find(tree, (node) => node.props?.['aria-label'] === 'Notifications').props.onClick();
  tree = render();
  assert.ok(find(tree, (node) => node.props?.children === 'No claim updates yet.'));

  response = [{ id: 1, claimNumber: 'CLM-1', statusLabel: 'Under review', occurredAt: '2026-01-01' }];
  interval();
  await flush();
  tree = render();
  assert.ok(find(tree, (node) => node.props?.['aria-label'] === 'Notifications: 1 recent claim updates'));
  assert.ok(find(tree, (node) => node.type === 'li' && node.props.children.includes('CLM-1')));

  response = new Error('Connection failed');
  focus();
  await flush();
  tree = render();
  assert.match(find(tree, (node) => node.props?.role === 'alert').props.children.join(''), /Connection failed/);
  assert.ok(find(tree, (node) => node.props?.['aria-label'] === 'Notifications'));
  cleanups.forEach((cleanup) => cleanup?.());
});
