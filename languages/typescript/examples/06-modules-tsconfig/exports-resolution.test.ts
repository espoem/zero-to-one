/**
 * Module 06 — executable proof of `exports` condition matching (§3.3).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeConditions,
  matchExportsCondition,
  type ExportsCondition,
} from '../lib/06-exports-resolution.ts';
import { orderProjectReferences } from '../lib/06-project-graph.ts';

const exportsMap: Record<string, ExportsCondition> = {
  '.': {
    types: { import: './types/esm.d.ts', require: './types/cjs.d.cts' },
    default: './src/index.js',
  },
  './public': {
    source: './src/public.ts',
    types: './types/public.d.ts',
    default: './src/public.js',
  },
};

test('exports conditions walk keys in order and distinguish import from require', () => {
  assert.equal(
    matchExportsCondition(exportsMap['.']!, activeConditions('import')),
    './types/esm.d.ts',
  );
  assert.equal(
    matchExportsCondition(exportsMap['.']!, activeConditions('require')),
    './types/cjs.d.cts',
  );
  assert.equal(
    matchExportsCondition(exportsMap['./public']!, activeConditions('import')),
    './types/public.d.ts',
  );
});

test('customConditions win when listed before later keys, and arrays fall back in order', () => {
  assert.equal(
    matchExportsCondition(exportsMap['./public']!, activeConditions('import', ['source'])),
    './src/public.ts',
  );
  const fallback: ExportsCondition = [
    { unknown: './never.js' },
    { node: './node.js' },
    './default.js',
  ];
  assert.equal(matchExportsCondition(fallback, activeConditions('import')), './node.js');
  assert.equal(
    matchExportsCondition({ browser: './browser.js' }, activeConditions('import')),
    undefined,
  );
});

test('project references build dependencies first and reject cycles', () => {
  const order = orderProjectReferences({
    app: ['core', 'shared'],
    core: [],
    shared: ['core'],
  });
  assert.ok(order.indexOf('core') < order.indexOf('shared'));
  assert.ok(order.indexOf('shared') < order.indexOf('app'));
  assert.ok(order.indexOf('core') < order.indexOf('app'));
  assert.throws(() => orderProjectReferences({ a: ['b'], b: ['a'] }), /Circular project reference/);
});
