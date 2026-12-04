import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function compile(name, imports = {}) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  return exports;
}

const api = compile('api');
const claims = compile('claims', {
  './api': api,
  './auth': { authenticatedRequest: (fn) => fn() },
});
const tasks = compile('tasks', {
  './api': api,
  './auth': { authenticatedRequest: (fn) => fn() },
});
const garages = compile('garages', { './api': api });

test('submits the claim and required report as authenticated multipart data', async (t) => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  globalThis.window = {};
  globalThis.localStorage = { getItem: () => 'test-token' };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });
  const report = new File(['report'], 'report.pdf', { type: 'application/pdf' });
  const details = { vehicleId: 1, description: 'Vehicle damaged' };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/claims$/);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.headers['Content-Type'], undefined);
    assert.deepEqual(JSON.parse(await options.body.get('claim').text()), details);
    assert.equal(options.body.get('claim').type, 'application/json');
    assert.equal(options.body.get('policeReport'), report);
    return Response.json({ summary: { id: 42 } }, { status: 201 });
  });
  assert.deepEqual(await claims.fileClaim(details, report), { summary: { id: 42 } });
});

test('assigns a garage with its quotation in an authenticated multipart request', async (t) => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  globalThis.window = {};
  globalThis.localStorage = { getItem: () => 'test-token' };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = previousStorage;
  });
  const quotation = new File(['quote'], 'quote.pdf', { type: 'application/pdf' });
  const details = { garageId: 8, quotedAmount: 700, approvedAmount: 650, warrantyDays: 90 };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/claims\/42\/garage$/);
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.headers['Content-Type'], undefined);
    assert.equal(options.body.get('request').type, 'application/json');
    assert.deepEqual(JSON.parse(await options.body.get('request').text()), details);
    assert.equal(options.body.get('quotation'), quotation);
    return Response.json({ id: 3 });
  });
  assert.deepEqual(await garages.assignGarage(42, details, quotation), { id: 3 });
});

test('preserves the JSON content type for regular requests', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['Content-Type'], 'application/json');
    return Response.json({});
  });
  await api.request('/claims', { method: 'POST', body: '{}' });
});

test('retrieves claim documents as authenticated blobs and surfaces access errors', async (t) => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  globalThis.window = {};
  globalThis.localStorage = { getItem: () => 'test-token' };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });

  let allowed = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/claims\/42\/documents\/7$/);
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return allowed
      ? new Response('PDF bytes', { headers: { 'Content-Type': 'application/pdf' } })
      : Response.json({ message: 'Access denied' }, { status: 403 });
  });
  const blob = await claims.getClaimDocument(42, 7);
  assert.equal(blob.type, 'application/pdf');
  assert.equal(await blob.text(), 'PDF bytes');
  allowed = false;
  await assert.rejects(claims.getClaimDocument(42, 7), /Access denied/);
});

test('opens the matching claim task and returns the updated claim', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/tasks\/7\/open$/);
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { claimId: 42 });
    return Response.json({ summary: { id: 42, status: 'UNDER_REVIEW' } });
  });

  assert.deepEqual(await tasks.openClaimTask(7, 42), { summary: { id: 42, status: 'UNDER_REVIEW' } });
});

test('assigns a claim only if it is still unassigned', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/tasks\/7\/assignment$/);
    assert.equal(options.method, 'PUT');
    assert.deepEqual(JSON.parse(options.body), { officerId: 3, onlyIfUnassigned: true });
    return Response.json({ id: 7, assigneeId: 3 });
  });
  assert.deepEqual(await tasks.assignTask(7, 3, true), { id: 7, assigneeId: 3 });
});
