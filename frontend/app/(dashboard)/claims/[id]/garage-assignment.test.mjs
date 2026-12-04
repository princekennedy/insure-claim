import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('./garage-assignment.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function setup({ hasPhoto = true, assign = async () => {}, refresh = async () => {} } = {}) {
  const states = [];
  let cursor = 0;
  let effect;
  const calls = [];
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(callback) { if (!effect) effect = callback; },
  };
  const ui = Object.fromEntries(['Alert', 'Button', 'Card', 'CardContent', 'CardHeader', 'CardTitle', 'Input', 'Select'].map((name) => [name, name]));
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react') return react;
    if (id === 'react/jsx-runtime') return require(id);
    if (id === '@/lib/components/ui') return ui;
    if (id === '@/lib/services/garages') return {
      getGarages: async () => ({ content: [{ id: 8, name: 'Workshop', city: 'Town', acceptingWork: true }], last: true }),
      assignGarage: async (...args) => { calls.push(args); await assign(...args); },
    };
    if (id.endsWith('.module.css')) return { default: {} };
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  const render = () => { cursor = 0; return exports.GarageAssignment({ claimId: 42, hasPhoto, onAssigned: refresh }); };
  render();
  effect();
  await new Promise((resolve) => setImmediate(resolve));
  function find(node, predicate) {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
      const found = find(child, predicate);
      if (found) return found;
    }
  }
  return {
    calls,
    find: (predicate) => find(render(), predicate),
    set: (label, value) => find(render(), (node) => node.props?.label === label).props.onChange({ target: { value } }),
    setQuotation: (file) => find(render(), (node) => node.props?.label === 'Garage quotation file').props.onChange({ target: { files: file ? [file] : [] } }),
  };
}

test('requires a photo and quotation file and records separate amounts', async () => {
  const missing = await setup({ hasPhoto: false });
  assert.equal(missing.find((node) => node.type === 'Button' && node.props.type === 'submit').props.disabled, true);
  const form = await setup();
  form.set('Garage', '8');
  form.set('Selected quotation', '700.00');
  form.set('Approved repair amount', '650.00');
  assert.equal(form.find((node) => node.type === 'Button' && node.props.type === 'submit').props.disabled, true);
  await form.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.match(form.find((node) => node.type === 'Alert' && node.props.type === 'error').props.children, /Upload the selected/);
  assert.equal(form.calls.length, 0);
  const file = new File(['quote'], 'quote.pdf', { type: 'application/pdf' });
  form.setQuotation(file);
  assert.equal(form.find((node) => node.type === 'Button' && node.props.type === 'submit').props.disabled, false);
  await form.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(form.calls, [[42, { garageId: 8, quotedAmount: 700, approvedAmount: 650, warrantyDays: 90 }, file]]);
});

test('does not resubmit an assignment if refreshing the claim fails', async () => {
  const form = await setup({ refresh: async () => { throw new Error('offline'); } });
  form.set('Garage', '8');
  form.set('Selected quotation', '700');
  form.set('Approved repair amount', '650');
  form.setQuotation(new File(['quote'], 'quote.pdf', { type: 'application/pdf' }));
  await form.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.match(form.find((node) => node.type === 'Alert' && node.props.type === 'error').props.children, /Garage assigned/);
  assert.equal(form.find((node) => node.type === 'Button' && node.props.type === 'submit').props.disabled, true);
});

test('shows upload or assignment errors and permits retry with the selected file', async () => {
  let attempts = 0;
  const form = await setup({ assign: async () => { if (++attempts === 1) throw new Error('Unsupported file type'); } });
  form.set('Garage', '8');
  form.set('Selected quotation', '700');
  form.set('Approved repair amount', '650');
  const file = new File(['quote'], 'quote.pdf', { type: 'application/pdf' });
  form.setQuotation(file);
  await form.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(form.find((node) => node.type === 'Alert' && node.props.type === 'error').props.children, 'Unsupported file type');
  assert.equal(form.find((node) => node.type === 'Button' && node.props.type === 'submit').props.disabled, false);
  await form.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(form.calls[1][2], file);
});
