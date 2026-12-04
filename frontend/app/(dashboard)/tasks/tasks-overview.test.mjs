import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('./tasks-overview.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const overview = {};
new Function('require', 'exports', compiled)(() => ({}), overview);

test('shows the empty message only when all accessible queues are empty', () => {
  assert.equal(overview.showEmptyQueue('has-tasks', 'empty', true), false);
  assert.equal(overview.showEmptyQueue('empty', 'has-tasks', true), false);
  assert.equal(overview.showEmptyQueue('empty', 'empty', true), true);
  assert.equal(overview.showEmptyQueue('empty', 'loading', true), false);
  assert.equal(overview.showEmptyQueue('error', 'empty', true), false);
  assert.equal(overview.showEmptyQueue('empty', 'error', true), false);
  assert.equal(overview.showEmptyQueue('empty', 'loading', false), true);
});

test('assignee search matches names and lists the current reviewer once', () => {
  const pickerSource = readFileSync(new URL('./assignment-picker.tsx', import.meta.url), 'utf8');
  const pickerCompiled = ts.transpileModule(pickerSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const picker = {};
  new Function('require', 'exports', pickerCompiled)(() => ({}), picker);
  const me = { id: 1, fullName: 'Ada Officer' };
  const another = { id: 2, fullName: 'Beth Reviewer' };
  assert.deepEqual(picker.matchingReviewers(me, [me, another], ''), [me, another]);
  assert.deepEqual(picker.matchingReviewers(me, [another], ' ADA '), [me]);
  assert.deepEqual(picker.matchingReviewers(me, [another], 'beth'), [another]);
  assert.deepEqual(picker.matchingReviewers(me, [another], 'missing'), []);
});
