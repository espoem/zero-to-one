import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

const examples = import.meta.dirname;
const shop = `${examples}/shop/.github`;

function run(tool: string, ...args: string[]): string {
  const { status, stdout, error } = spawnSync(tool, args, { encoding: 'utf8' });
  if (error || status === null) throw new Error(`${tool} did not run`, { cause: error });
  return stdout;
}

/** The names of the audits that zizmor reports, without access to the network. */
function audits(path: string): string[] {
  const findings: { ident: string }[] = JSON.parse(
    run('zizmor', '--offline', '--no-progress', '--no-exit-codes', '--format', 'json', path),
  );
  return [...new Set(findings.map(({ ident }) => ident))].toSorted();
}

function actionlint(...files: string[]): string {
  return run('actionlint', '-shellcheck=', '-pyflakes=', '-no-color', '-oneline', ...files);
}

test('actionlint finds no error in the workflows of the shop', () => {
  const files = readdirSync(`${shop}/workflows`).map((file) => `${shop}/workflows/${file}`);
  assert.equal(files.length, 4);
  assert.equal(actionlint(...files), '');
});

test('zizmor finds nothing in the shop except the older form of a local reference', () => {
  assert.deepEqual(audits(shop), ['self-repository']);
});

test('zizmor reports a title inside of run as template-injection', () => {
  assert.deepEqual(audits(`${examples}/insecure/title-in-script.yml`), ['template-injection']);
});

test('zizmor reports the checkout of a fork on pull_request_target', () => {
  const found = audits(`${examples}/insecure/pull-request-target.yml`);
  assert.ok(found.includes('dangerous-triggers'));
  assert.ok(found.includes('unsafe-checkout'));
  assert.ok(found.includes('unpinned-uses'));
});

test('zizmor reports toJSON(secrets) and a checkout that leaves its token behind', () => {
  const found = audits(`${examples}/insecure/all-secrets.yml`);
  assert.deepEqual(found, ['artipacked', 'overprovisioned-secrets']);
});

test('actionlint 1.7.12 does not know cache-mode, queue and the reference with a dollar sign', () => {
  const lines = actionlint(`${examples}/too-new/newer-than-actionlint.yml`).trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0]!, /unexpected key "cache-mode"/);
  assert.match(lines[1]!, /unexpected key "queue"/);
  assert.match(lines[2]!, /ref is missing/);
});
