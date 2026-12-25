import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { readResult, resultKey, writeResult } from './results.mjs';

const OPTIONS = { args: ['-strictThrows'], tools: ['lock', 'v26.15.1'] };
let root;
const put = (name, text) => writeFileSync(join(root, name), text);
const key = (options = {}) => resultKey(join(root, 'a.tla.ts'), { root, ...OPTIONS, ...options });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tla-check-'));
  put('a.tla.ts', "import { step } from './lib.ts';\nexport const go = () => step();\n");
  put('lib.ts', "export * from './deep.ts';\n");
  put('deep.ts', "import type { T } from './types.ts';\nexport const step = (): T => 1;\n");
  put('types.ts', 'export type T = number;\n');
});
afterEach(() => rmSync(root, { recursive: true }));

test('the same inputs give the same key', () => {
  assert.match(key(), /^[0-9a-f]{64}$/);
  assert.equal(key(), key());
});

for (const file of ['a.tla.ts', 'lib.ts', 'deep.ts', 'types.ts']) {
  test(`a change of ${file} changes the key`, () => {
    const before = key();
    put(file, `// changed\n${file === 'lib.ts' ? "export * from './deep.ts';\n" : ''}`);
    assert.notEqual(key(), before);
  });
}

test('other options, tools or Node change the key', () => {
  assert.notEqual(key({ args: ['-checkDeadlock'] }), key());
  assert.notEqual(key({ tools: ['lock', 'v27.0.0'] }), key());
});

test('a file that the model does not import does not change the key', () => {
  const before = key();
  put('other.ts', 'export {};\n');
  assert.equal(key(), before);
});

for (const [name, text] of [
  ['a package', "import x from 'x';\nexport const step = () => x;\n"],
  ['a dynamic import', "export const step = () => import('./types.ts');\n"],
  ['a missing file', "export * from './gone.ts';\n"],
  ['a syntax error', 'export const = ;\n'],
]) {
  test(`a model with ${name} has no key and always runs`, () => {
    put('deep.ts', text);
    assert.equal(key(), null);
  });
}

test('a damaged result counts as missing', () => {
  const cache = join(root, 'cache');
  assert.equal(readResult(cache, 'k'), null);
  writeResult(cache, 'k', { status: 0, output: 'ok', error: null });
  assert.deepEqual(readResult(cache, 'k'), { status: 0, output: 'ok', error: null });
  writeFileSync(join(cache, 'k.json'), '{"status"');
  assert.equal(readResult(cache, 'k'), null);
});
