import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const run = (script) =>
  spawnSync(process.execPath, [`${import.meta.dirname}/run.mjs`, process.execPath, '-e', script], {
    encoding: 'utf8',
  }).status;

test('passes only when the command passes and nothing was skipped', () => {
  assert.equal(run("console.log('ℹ skipped 0')"), 0);
  assert.equal(run("console.log('ℹ skipped 0'); console.log('ℹ skipped 2')"), 1);
  assert.equal(run("console.log('5 passed, 3 skipped in 0.1s')"), 1);
  assert.equal(run('process.exit(3)'), 1);
});
