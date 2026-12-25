import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createPublishFolderAction } from './plugins/scaffolder-module-shop/publish-folder.ts';

let root = '';
let repositories = '';
let workspacePath = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'publish-'));
  repositories = join(root, 'repositories');
  workspacePath = join(root, 'workspace');
  mkdirSync(repositories);
  mkdirSync(workspacePath);
  writeFileSync(join(workspacePath, 'catalog-info.yaml'), 'kind: Component\n');
});
afterEach(() => rmSync(root, { recursive: true }));

type Context = Parameters<ReturnType<typeof createPublishFolderAction>['handler']>[0];

/** The parts of the context that the action uses. In a project with Jest, use createMockActionContext. */
const run = async (name: string, isDryRun = false): Promise<Record<string, unknown>> => {
  const outputs: Record<string, unknown> = {};
  const context = {
    input: { name },
    workspacePath,
    isDryRun,
    logger: { info: () => undefined },
    output: (key: string, value: unknown) => {
      outputs[key] = value;
    },
  };
  await createPublishFolderAction(repositories).handler(context as unknown as Context);
  return outputs;
};

test('the workspace becomes a repository', async () => {
  await run('invoices');
  assert.ok(existsSync(join(repositories, 'invoices', 'catalog-info.yaml')));
});

test('a dry run publishes nothing', async () => {
  const outputs = await run('invoices', true);
  assert.equal(outputs['remoteUrl'], 'https://git.example.com/invoices');
  assert.equal(existsSync(join(repositories, 'invoices')), false);
});

test('an existing repository is not overwritten', async () => {
  await run('invoices');
  await assert.rejects(run('invoices'), /invoices already exists/);
});

test('a name cannot leave the folder of the repositories', async () => {
  await assert.rejects(run('../outside'), /not allowed|outside|escapes/i);
  assert.equal(existsSync(join(root, 'outside')), false);
});
