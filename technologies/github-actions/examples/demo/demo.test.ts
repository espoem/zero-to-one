import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const skip =
  spawnSync('act', ['--version']).status === 0 ? false : 'act is not installed: run mise install';

let directory = '';

function git(...args: string[]): void {
  const identity = ['-c', 'user.name=demo', '-c', 'user.email=demo@example.com'];
  const { status, stderr } = spawnSync(
    'git',
    [...identity, '-c', 'commit.gpgsign=false', ...args],
    {
      cwd: directory,
      encoding: 'utf8',
    },
  );
  assert.equal(status, 0, stderr);
}

/** Runs CI of the shop on this machine. `-self-hosted` means: no container. */
function runCi(): { status: number | null; log: string } {
  const platform = ['-P', 'ubuntu-latest=-self-hosted'];
  const { status, stdout, stderr } = spawnSync(
    'act',
    ['push', '-W', '.github/workflows/ci.yml', ...platform],
    { cwd: directory, encoding: 'utf8', timeout: 90_000 },
  );
  return { status, log: stdout + stderr };
}

before(() => {
  if (skip) return;
  directory = mkdtempSync(join(tmpdir(), 'shop-'));
  cpSync(`${import.meta.dirname}/../shop`, directory, { recursive: true });
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/octo-org/shop.git');
  git('add', '.');
  git('commit', '-q', '-m', 'shop');
});

after(() => {
  if (directory) rmSync(directory, { recursive: true });
});

test('the gate is green when tests and size pass, and it gets the size', { skip }, () => {
  const { status, log } = runCi();
  assert.equal(status, 0, log);
  assert.match(log, /results: success success, size: \d+/);
});

test('the gate is red when the file is too large', { skip }, () => {
  appendFileSync(join(directory, 'src/cart.js'), `// ${'x'.repeat(400)}\n`);
  git('commit', '-q', '-a', '-m', 'too large');
  const { status, log } = runCi();
  assert.notEqual(status, 0);
  assert.match(log, /results: success failure/);
});
