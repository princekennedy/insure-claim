import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function compile(name, imports = {}) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    if (id in imports) return imports[id];
    throw new Error(`Unexpected import: ${id}`);
  }, exports);
  return exports;
}

test('retrieves recent claim activity with authentication and propagates errors', async (t) => {
  const oldWindow = globalThis.window;
  const oldStorage = globalThis.localStorage;
  globalThis.window = { location: { origin: 'http://localhost:3000' } };
  globalThis.localStorage = { getItem: () => 'customer-token' };
  t.after(() => {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  });
  const api = compile('api');
  const service = compile('customer-activity', { './api': api });
  let success = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/v1\/claims\/recent-activity$/);
    assert.equal(options.headers.Authorization, 'Bearer customer-token');
    assert.equal(options.cache, 'no-store');
    return success
      ? Response.json([{ id: 1, claimNumber: 'CLM-1', statusLabel: 'Under review', occurredAt: '2026-01-01T00:00:00Z' }])
      : Response.json({ message: 'Access denied' }, { status: 403 });
  });
  assert.equal((await service.getRecentClaimActivity())[0].claimNumber, 'CLM-1');
  success = false;
  await assert.rejects(service.getRecentClaimActivity(), /Access denied/);
});
