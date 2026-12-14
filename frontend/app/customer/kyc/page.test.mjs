import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const verification = {
  id: 5,
  status: 'REJECTED',
  statusLabel: 'Rejected',
  documentType: 'NIC',
  maskedDocumentNumber: '•••• 4821',
  fullNameOnDocument: 'Maya Perera',
  submittedAt: '2026-03-10T09:00:00Z',
  verifiedAt: null,
  resubmissionAllowed: true,
};

function setup({ current = verification, submitResult = verification } = {}) {
  const state = [];
  let index = 0;
  let effect;
  let submission;
  const react = {
    useState(initial) {
      const currentIndex = index++;
      if (!(currentIndex in state)) state[currentIndex] = typeof initial === 'function' ? initial() : initial;
      return [
        state[currentIndex],
        (value) => { state[currentIndex] = typeof value === 'function' ? value(state[currentIndex]) : value; },
      ];
    },
    useEffect(callback) { effect = callback; },
  };
  const source = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const imports = {
    react,
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@/lib/components/ui': Object.fromEntries(
      ['PageHeader', 'Button', 'Input', 'Select', 'Badge', 'Alert', 'PageLoader']
        .map((name) => [name, name]),
    ),
    '@/lib/services/kyc': {
      getCurrentKyc: async () => current,
      submitKyc: async (...args) => {
        submission = args;
        return submitResult;
      },
    },
    '@/lib/types/kyc': {
      KYC_DOCUMENT_TYPE_LABELS: {
        NIC: 'National Identity Card',
        PASSPORT: 'Passport',
        DRIVING_LICENSE: 'Driving Licence',
      },
    },
    '@/lib/types/claim': { formatDateTime: (value) => `Date: ${value}` },
    './kyc.module.css': { default: {} },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);

  return {
    render() {
      index = 0;
      return exports.default();
    },
    load() { effect(); },
    getSubmission() { return submission; },
  };
}

function findAll(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, predicate));
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...findAll(node.props?.children, predicate)];
}

const find = (tree, predicate) => findAll(tree, predicate)[0];

async function loadedPage(options) {
  const app = setup(options);
  assert.equal(app.render().type, 'PageLoader');
  app.load();
  await new Promise((resolve) => setImmediate(resolve));
  return app;
}

test('shows verification as a responsive list row with resubmission only when allowed', async () => {
  const app = await loadedPage();
  let tree = app.render();
  const row = find(tree, (node) => node.type === 'article');
  assert.ok(row);
  assert.ok(find(row, (node) => node.type === 'Badge'));
  assert.equal(find(tree, (node) => node.type === 'Select'), undefined);
  assert.equal(find(tree, (node) => node.type === 'Button').props.children, 'Submit Again');

  find(tree, (node) => node.type === 'Button').props.onClick();
  tree = app.render();
  assert.ok(find(tree, (node) => node.type === 'form'));
  assert.equal(find(tree, (node) => node.props?.type === 'file').props.required, true);
});

test('hides resubmission when it is disallowed or verification is complete', async () => {
  for (const current of [
    { ...verification, resubmissionAllowed: false },
    { ...verification, status: 'VERIFIED', statusLabel: 'Verified', verifiedAt: '2026-03-11T09:00:00Z' },
  ]) {
    const app = await loadedPage({ current });
    assert.equal(find(app.render(), (node) => node.type === 'Button'), undefined);
  }
});

test('requires a document image before submitting and sends the form values', async () => {
  const app = await loadedPage({ current: null });
  let tree = app.render();
  const form = find(tree, (node) => node.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  tree = app.render();
  assert.match(find(tree, (node) => node.type === 'Alert').props.children, /photo.*required/i);

  find(tree, (node) => node.type === 'Select').props.onChange({ target: { value: 'PASSPORT' } });
  find(tree, (node) => node.type === 'Input' && node.props.label === 'Document Number')
    .props.onChange({ target: { value: 'P-12345' } });
  find(tree, (node) => node.type === 'Input' && node.props.label === 'Full Name on Document')
    .props.onChange({ target: { value: 'Maya Perera' } });
  find(tree, (node) => node.type === 'Input' && node.props.label === 'Date of Birth')
    .props.onChange({ target: { value: '1990-04-12' } });
  find(tree, (node) => node.props?.type === 'file')
    .props.onChange({ target: { files: [{ name: 'identity.png' }] } });

  tree = app.render();
  await find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(app.getSubmission(), [
    {
      documentType: 'PASSPORT',
      documentNumber: 'P-12345',
      fullNameOnDocument: 'Maya Perera',
      dateOfBirth: '1990-04-12',
    },
    { frontImage: { name: 'identity.png' } },
  ]);
});
