import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('./claim-submission-form.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function setup({ upload = async () => {} } = {}) {
  const states = [];
  let cursor = 0;
  let effect;
  const calls = { claims: [], uploads: [], success: [] };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => {
        states[index] = typeof value === 'function' ? value(states[index]) : value;
      }];
    },
    useEffect(callback) {
      if (!effect) effect = callback;
    },
  };
  const ui = Object.fromEntries([
    'Button', 'Card', 'CardContent', 'CardFooter', 'CardHeader', 'CardTitle',
    'EmptyState', 'Input', 'PageLoader', 'Select', 'Textarea', 'Alert',
  ].map((name) => [name, name]));
  const services = {
    fileClaim: async (data, report) => {
      calls.claims.push({ data, report });
      return { summary: { id: 42 } };
    },
    uploadDocument: async (id, file, type) => {
      calls.uploads.push([id, file.name, type]);
      return upload(id, file, type);
    },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react') return react;
    if (id === 'react/jsx-runtime') return require(id);
    if (id === '@/lib/components/ui') return ui;
    if (id === '@/lib/services/vehicles') return { getVehicles: async () => [{ id: 1 }] };
    if (id === '@/lib/services/policies') return { getPolicies: async () => [] };
    if (id === '@/lib/services/claims') return services;
    if (id === '@/lib/types/claim') return { INCIDENT_TYPE_LABELS: { ACCIDENT: 'Accident' } };
    if (id.endsWith('.module.css')) return { default: {} };
    throw new Error(`Unexpected import: ${id}`);
  }, exports);

  const props = { onSuccess: (id) => calls.success.push(id), onAddVehicle() {} };
  const render = () => {
    cursor = 0;
    return exports.ClaimSubmissionForm(props);
  };
  render();
  effect();
  await new Promise((resolve) => setImmediate(resolve));
  const find = (tree, predicate) => {
    if (!tree || typeof tree !== 'object') return undefined;
    if (predicate(tree)) return tree;
    for (const child of Array.isArray(tree.props?.children) ? tree.props.children : [tree.props?.children]) {
      const result = find(child, predicate);
      if (result) return result;
    }
  };
  const byLabel = (label) => find(render(), (node) => node.props?.label === label);
  const byType = (type) => find(render(), (node) => node.type === type);
  const byButtonText = (text) => find(render(), (node) => node.type === 'Button' && node.props.children === text);

  byLabel('Vehicle').props.onChange({ target: { value: '1' } });
  byLabel('Incident Type').props.onChange({ target: { value: 'ACCIDENT' } });
  byLabel('Description').props.onChange({ target: { value: 'A damaged vehicle' } });

  return { calls, byLabel, byType, byButtonText };
}

const pdf = () => new File(['report'], 'report.pdf', { type: 'application/pdf' });
const image = (name) => new File(['image'], name, { type: 'image/jpeg' });
const selectFiles = (form, label, files) => form.byLabel(label).props.onChange({ target: { files } });
const submit = (form) => form.byType('form').props.onSubmit({ preventDefault() {} });

test('files a claim and uploads the police report and all vehicle images', async () => {
  const form = await setup();
  const report = pdf();
  selectFiles(form, 'Police report', [report]);
  selectFiles(form, 'Vehicle images (optional)', [image('front.jpg'), image('rear.jpg')]);
  await submit(form);
  assert.equal(form.calls.claims.length, 1);
  assert.equal(form.calls.claims[0].report, report);
  assert.equal(form.calls.claims[0].data.reportedByPolice, true);
  assert.deepEqual(form.calls.uploads, [
    [42, 'front.jpg', 'DAMAGE_PHOTO'],
    [42, 'rear.jpg', 'DAMAGE_PHOTO'],
  ]);
  assert.deepEqual(form.calls.success, [42]);
});

test('retries only remaining attachments without submitting another claim', async () => {
  let fail = true;
  const form = await setup({ upload: async (_id, file) => {
    if (file.name === 'front.jpg' && fail) {
      fail = false;
      throw new Error('Storage unavailable');
    }
  } });
  selectFiles(form, 'Police report', [pdf()]);
  selectFiles(form, 'Vehicle images (optional)', [image('front.jpg'), image('rear.jpg')]);
  await submit(form);
  assert.match(form.byType('Alert').props.children, /Claim #42 was submitted.*Storage unavailable/);
  assert.deepEqual(form.calls.success, []);
  await form.byButtonText('Retry uploads').props.onClick();
  assert.equal(form.calls.claims.length, 1);
  assert.deepEqual(form.calls.uploads.map((call) => call[1]), ['front.jpg', 'front.jpg', 'rear.jpg']);
  assert.deepEqual(form.calls.success, [42]);
});

test('rejects invalid attachments before creating a claim', async () => {
  const form = await setup();
  selectFiles(form, 'Police report', [image('not-a-report.jpg')]);
  await submit(form);
  assert.match(form.byType('Alert').props.children, /not-a-report.jpg/);
  assert.equal(form.calls.claims.length, 0);
});

test('rejects an oversized image before creating a claim', async () => {
  const form = await setup();
  selectFiles(form, 'Police report', [pdf()]);
  selectFiles(form, 'Vehicle images (optional)', [
    new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' }),
  ]);
  await submit(form);
  assert.match(form.byType('Alert').props.children, /no larger than 10 MB/);
  assert.equal(form.calls.claims.length, 0);
});

test('allows continuing after an upload fails without filing again', async () => {
  const form = await setup({ upload: async () => { throw new Error('Storage unavailable'); } });
  selectFiles(form, 'Police report', [pdf()]);
  selectFiles(form, 'Vehicle images (optional)', [image('front.jpg')]);
  await submit(form);
  form.byButtonText('Continue without remaining attachments').props.onClick();
  assert.equal(form.calls.claims.length, 1);
  assert.deepEqual(form.calls.success, [42]);
});

test('requires a police report before creating a claim', async () => {
  const form = await setup();
  await submit(form);
  assert.match(form.byType('Alert').props.children, /attach a police report PDF/);
  assert.equal(form.calls.claims.length, 0);
});

test('accepts a police report without any images', async () => {
  const form = await setup();
  selectFiles(form, 'Police report', [pdf()]);
  await submit(form);
  assert.deepEqual(form.calls.uploads, []);
  assert.deepEqual(form.calls.success, [42]);
});
