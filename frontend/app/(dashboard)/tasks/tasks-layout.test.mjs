import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import postcss from 'postcss';

test('queue table and controls have styles outside viewport-specific rules', () => {
  const css = postcss.parse(readFileSync(new URL('./tasks.module.css', import.meta.url), 'utf8'));
  for (const selector of ['.table', '.tableScroll', '.filters', '.searchBar', '.status']) {
    assert.ok(css.nodes.some((node) => node.type === 'rule' && node.selector === selector), `${selector} must apply at desktop widths`);
  }
  const scroll = css.nodes.find((node) => node.type === 'rule' && node.selector === '.tableScroll');
  assert.ok(scroll.nodes.some((node) => node.prop === 'overflow-x' && node.value === 'auto'));
});

test('task surfaces and controls follow theme tokens with dark-only status and focus colors', () => {
  const css = postcss.parse(readFileSync(new URL('./tasks.module.css', import.meta.url), 'utf8'));
  const normalize = (selector) => selector.replace(/\s+/g, ' ').trim();
  const rule = (selector) => css.nodes.find((node) => node.type === 'rule' && normalize(node.selector) === normalize(selector));
  const value = (selector, property) => rule(selector)?.nodes.find((node) => node.prop === property)?.value;
  assert.equal(value('.filters select, .searchBar input', 'background'), 'var(--theme-surface-muted)');
  assert.equal(value('.table', 'background'), 'var(--theme-surface)');
  assert.equal(value('.table tbody tr:hover, .table tbody tr:focus-within', 'background'), 'var(--theme-surface-hover)');
  assert.equal(value('.status', 'background'), '#dbeafe');
  assert.equal(value(":global([data-theme='dark']) .status", 'background'), '#173b58');
  assert.equal(value(":global([data-theme='dark']) .filters select:focus-visible,\n  :global([data-theme='dark']) .searchBar input:focus-visible", 'outline-color'), '#a8d7ff');
});

test('control and row action borders remain visible against both theme surfaces', () => {
  const taskCss = postcss.parse(readFileSync(new URL('./tasks.module.css', import.meta.url), 'utf8'));
  const globals = postcss.parse(readFileSync(new URL('../../globals.css', import.meta.url), 'utf8'));
  const rule = (root, selector) => root.nodes.find((node) => node.type === 'rule' && node.selector === selector);
  const declaration = (node, prop) => node.nodes.find((item) => item.prop === prop).value;
  assert.equal(declaration(rule(taskCss, '.filters select, .searchBar input'), 'border'), '1px solid var(--theme-text-muted)');
  assert.equal(declaration(rule(taskCss, '.table .rowAction'), 'border'), '1px solid var(--theme-text-muted)');
  assert.equal(declaration(rule(taskCss, '.table .rowAction'), 'background'), 'var(--theme-surface)');
  assert.equal(declaration(rule(taskCss, '.reviewForm textarea'), 'border'), '1px solid var(--theme-text-muted)');
  assert.equal(declaration(rule(taskCss, '.select'), 'border'), '1px solid var(--theme-text-muted)');

  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255);
    const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  for (const selector of [':root', ":root[data-theme='dark']"]) {
    const theme = rule(globals, selector);
    const border = luminance(declaration(theme, '--theme-text-muted'));
    for (const surface of ['--theme-surface', '--theme-surface-muted', '--theme-surface-hover']) {
      const background = luminance(declaration(theme, surface));
      const contrast = (Math.max(border, background) + 0.05) / (Math.min(border, background) + 0.05);
      assert.ok(contrast >= 3, `${selector} ${surface} contrast ${contrast.toFixed(2)} is below 3:1`);
    }
  }
});
