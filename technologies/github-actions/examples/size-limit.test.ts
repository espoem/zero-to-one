import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const main = new URL('./shop/.github/actions/size-limit/main.js', import.meta.url).pathname;

function runAction(inputs: Record<string, string>) {
  const directory = mkdtempSync(join(tmpdir(), 'action-'));
  const files = { GITHUB_OUTPUT: 'output', GITHUB_STEP_SUMMARY: 'summary' };
  const env = Object.fromEntries(
    Object.entries(files).map(([name, file]) => [name, join(directory, file)]),
  );
  for (const file of Object.values(env)) writeFileSync(file, '');
  writeFileSync(join(directory, 'cart.js'), 'x'.repeat(100));
  const { status, stdout } = spawnSync(process.execPath, [main], {
    cwd: directory,
    encoding: 'utf8',
    env: { ...env, ...inputs },
  });
  return { status, stdout, output: readFileSync(env['GITHUB_OUTPUT']!, 'utf8') };
}

test('a file below the limit passes and its size is an output', () => {
  const result = runAction({ INPUT_PATH: 'cart.js', 'INPUT_LIMIT-BYTES': '100' });
  assert.equal(result.status, 0);
  assert.equal(result.output, 'bytes=100\n');
});

test('a file above the limit fails with an annotation', () => {
  const result = runAction({ INPUT_PATH: 'cart.js', 'INPUT_LIMIT-BYTES': '99' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^::error title=Size limit::cart\.js has 100 bytes/);
});

test('an input name keeps its hyphen, so the name with an underscore is empty', () => {
  const result = runAction({ INPUT_PATH: 'cart.js', INPUT_LIMIT_BYTES: '100' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /limit-bytes must be a positive whole number/);
});
