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

test('preserves the JSON content type for regular requests', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['Content-Type'], 'application/json');
    return Response.json({});
  });
  await api.request('/claims', { method: 'POST', body: '{}' });
});
