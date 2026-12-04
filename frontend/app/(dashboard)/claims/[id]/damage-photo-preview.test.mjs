import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const flush = () => new Promise((resolve) => setImmediate(resolve));

function load(file, imports) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  return exports;
}

function hooks() {
  const states = [];
  let cursor = 0;
  const effects = [];
  return {
    effects,
    reset() { cursor = 0; effects.length = 0; },
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
      },
      useEffect(effect) { effects.push(effect); },
    },
  };
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return undefined;
  if (predicate(node)) return node;
  for (const child of Array.isArray(node.props?.children) ? node.props.children : [node.props?.children]) {
    const found = find(child, predicate);
    if (found) return found;
  }
}

test('photo thumbnail loads authenticated content, retries errors and releases its URL', async (t) => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = (url) => revoked.push(url);
  t.after(() => { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; });
  let fail = true;
  const calls = [];
  let viewed = false;
  const h = hooks();
  const { DamagePhotoPreview } = load('./damage-photo-preview.tsx', {
    react: h.react,
    '@/lib/services/claims': { getClaimDocument: async (...args) => {
      calls.push(args);
      if (fail) throw new Error('offline');
      return new Blob(['image']);
    } },
    './claim-detail.module.css': { default: {} },
  });
  const render = () => { h.reset(); return DamagePhotoPreview({ claimId: 1, document: { id: 8, fileName: 'damage.jpg' }, onView: () => { viewed = true; } }); };
  assert.equal(render().props.role, 'status');
  let cleanup = h.effects[0]();
  await flush();
  assert.match(find(render(), (node) => node.type === 'span').props.children.join(''), /offline/);
  find(render(), (node) => node.type === 'button').props.onClick();
  cleanup();
  fail = false;
  render();
  cleanup = h.effects[0]();
  await flush();
  let tree = render();
  assert.equal(find(tree, (node) => node.type === 'img').props.src, 'blob:photo');
  tree.props.onClick();
  assert.equal(viewed, true);
  find(tree, (node) => node.type === 'img').props.onError();
  tree = render();
  assert.match(find(tree, (node) => node.type === 'span').props.children.join(''), /cannot be displayed/);
  cleanup();
  assert.deepEqual(revoked, ['blob:photo']);
  assert.deepEqual(calls, [[1, 8], [1, 8]]);
});

test('a photo that finishes loading after unmount releases its URL', async (t) => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.createObjectURL = () => 'blob:late';
  URL.revokeObjectURL = (url) => revoked.push(url);
  t.after(() => { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; });
  let resolveDocument;
  const h = hooks();
  const { DamagePhotoPreview } = load('./damage-photo-preview.tsx', {
    react: h.react,
    '@/lib/services/claims': { getClaimDocument: () => new Promise((resolve) => { resolveDocument = resolve; }) },
    './claim-detail.module.css': { default: {} },
  });
  DamagePhotoPreview({ claimId: 1, document: { id: 8, fileName: 'damage.jpg' }, onView() {} });
  const cleanup = h.effects[0]();
  cleanup();
  resolveDocument(new Blob(['image']));
  await flush();
  assert.deepEqual(revoked, ['blob:late']);
});

test('uploaded damage photos get a thumbnail and an image dialog while PDFs keep their preview', async (t) => {
  const originalWindow = globalThis.window;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  globalThis.window = { location: { search: '' } };
  URL.createObjectURL = () => 'blob:large-photo';
  URL.revokeObjectURL = () => {};
  t.after(() => {
    if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  });
  const photo = { id: 2, fileName: 'damage.jpg', contentType: 'image/jpeg', documentType: 'DAMAGE_PHOTO' };
  const pdf = { id: 3, fileName: 'report.pdf', contentType: 'application/pdf', documentType: 'POLICE_REPORT' };
  const h = hooks();
  const names = ['PageHeader', 'Card', 'CardHeader', 'CardTitle', 'CardContent', 'Badge', 'ProgressBar', 'Button', 'PageLoader', 'EmptyState', 'Select', 'Input', 'Alert', 'Dialog'];
  const page = load('./page.tsx', {
    react: h.react,
    'next/navigation': { useParams: () => ({ id: '1' }) },
    '@/lib/components/ui': Object.fromEntries(names.map((name) => [name, name])),
    '@/lib/services/claims': {
      getClaim: async () => ({ summary: { status: 'SUBMITTED', incidentType: 'ACCIDENT' }, timeline: [], documents: [pdf], nextStages: [], fraudAlerts: [] }),
      uploadDocument: async (id, file, type) => { assert.equal(id, 1); assert.equal(type, 'DAMAGE_PHOTO'); return photo; },
      getClaimDocument: async () => new Blob(['image']),
    },
    '@/lib/services/tasks': {},
    '@/lib/types/claim': { CLAIM_DOCUMENT_TYPE_LABELS: { DAMAGE_PHOTO: 'Damage photo' }, INCIDENT_TYPE_LABELS: {}, formatDateTime: () => '', formatCurrency: () => '' },
    './claim-presentation': { visibleNextStages: (v) => v, visibleClaimProgress: () => ({}), visibleClaimTimeline: (v) => v },
    './garage-assignment': { GarageAssignment: 'GarageAssignment' },
    './damage-photo-preview': { DamagePhotoPreview: 'DamagePhotoPreview' },
    './claim-detail.module.css': { default: {} },
  });
  const render = () => { h.reset(); return page.default(); };
  render();
  h.effects[0]();
  await flush();
  let tree = render();
  assert.ok(find(tree, (node) => node.props?.['aria-label'] === 'View report.pdf'));
  await find(tree, (node) => node.type === 'input' && node.props.type === 'file').props.onChange({ target: { files: [{}], value: 'damage.jpg' } });
  tree = render();
  const thumbnail = find(tree, (node) => node.type === 'DamagePhotoPreview');
  assert.equal(thumbnail.props.document, photo);
  thumbnail.props.onView();
  render();
  const cleanup = h.effects[1]();
  await flush();
  tree = render();
  const dialog = find(tree, (node) => node.type === 'Dialog');
  assert.equal(dialog.props.isOpen, true);
  assert.equal(find(dialog, (node) => node.type === 'img').props.src, 'blob:large-photo');
  assert.equal(find(dialog, (node) => node.type === 'iframe'), undefined);
  cleanup();
  dialog.props.onClose();
  tree = render();
  find(tree, (node) => node.props?.['aria-label'] === 'View report.pdf').props.onClick();
  render();
  const pdfCleanup = h.effects[1]();
  await flush();
  const pdfDialog = find(render(), (node) => node.type === 'Dialog');
  assert.ok(find(pdfDialog, (node) => node.type === 'iframe'));
  pdfCleanup();
});
