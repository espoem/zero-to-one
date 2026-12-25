import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const URL = 'http://127.0.0.1:17007';
const folder = import.meta.dirname;
let portal: ChildProcess;
let repositories = '';
let log = '';
let token = '';

async function call(path: string, method = 'GET', body?: unknown): Promise<Response> {
  return fetch(`${URL}/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function until<T>(what: string, ask: () => Promise<T | undefined>): Promise<T> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const answer = await ask().catch(() => undefined);
    if (answer !== undefined) return answer;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`not reached: ${what}\n${log.slice(-3000)}`);
}
const entity = async (ref: string) => {
  const response = await call(`/catalog/entities/by-name/${ref}`);
  return response.ok ? ((await response.json()) as { metadata: { uid: string } }) : undefined;
};
async function runTemplate(values: Record<string, unknown>): Promise<string> {
  const started = await call('/scaffolder/v2/tasks', 'POST', {
    templateRef: 'template:default/new-service',
    values,
  });
  const { id } = (await started.json()) as { id?: string };
  if (!id) return `refused ${started.status}`;
  return until(`task ${id}`, async () => {
    const task = (await (await call(`/scaffolder/v2/tasks/${id}`)).json()) as { status: string };
    return ['completed', 'failed', 'cancelled'].includes(task.status) ? task.status : undefined;
  });
}

describe('the portal', () => {
  before(async () => {
    repositories = mkdtempSync(join(tmpdir(), 'portal-'));
    portal = spawn(process.execPath, ['backend.ts', '--config', 'app-config.yaml'], {
      cwd: folder,
      env: { ...process.env, PORTAL_REPOSITORIES: repositories, LOG_LEVEL: 'info' },
    });
    for (const stream of [portal.stdout, portal.stderr]) {
      stream?.on('data', (text: Buffer) => {
        log += text.toString();
      });
    }
    token = await until('login', async () => {
      const response = await fetch(`${URL}/api/auth/guest/refresh`, {
        headers: { 'x-requested-with': 'XMLHttpRequest' },
      });
      if (!response.ok) return undefined;
      return ((await response.json()) as { backstageIdentity: { token: string } }).backstageIdentity
        .token;
    });
    await until('template', () => entity('template/default/new-service'));
  });
  after(() => {
    portal.kill();
    rmSync(repositories, { recursive: true });
  });

  test('a request without a login is refused', async () => {
    assert.equal((await fetch(`${URL}/api/catalog/entities`)).status, 401);
  });

  test('a template creates a service that appears in the catalog', async () => {
    assert.equal(await runTemplate({ name: 'invoices', owner: 'group:default/shop' }), 'completed');
    const text = readFileSync(join(repositories, 'invoices', 'catalog-info.yaml'), 'utf8');
    assert.match(text, /owner: group:default\/shop/);
    assert.equal(existsSync(join(repositories, 'invoices', 'schema.sql')), false);
    await until('the new service', () => entity('component/default/invoices'));
  });

  test('the next scheduled run rates the new service', async () => {
    const score = await until('the score', async () => {
      const response = await call('/scorecard/scores/component/default/invoices');
      return response.ok ? ((await response.json()) as { percent: number }) : undefined;
    });
    assert.ok(score.percent > 0);
  });

  test('a condition adds the step for the database', async () => {
    const values = { name: 'stock-list', owner: 'group:default/shop', withDatabase: true };
    assert.equal(await runTemplate(values), 'completed');
    const text = readFileSync(join(repositories, 'stock-list', 'schema.sql'), 'utf8');
    assert.match(text, /stock_list_events/);
    await until('the new service', () => entity('component/default/stock-list'));
  });

  test('wrong input is refused before a step runs', async () => {
    assert.equal(await runTemplate({ name: '../etc', owner: 'group:default/shop' }), 'refused 400');
  });

  test('only an owner removes an entity', async () => {
    const own = await until('own', () => entity('component/default/order-service'));
    const foreign = await until('foreign', () => entity('component/default/old-report'));
    assert.equal(
      (await call(`/catalog/entities/by-uid/${foreign.metadata.uid}`, 'DELETE')).status,
      403,
    );
    assert.equal(
      (await call(`/catalog/entities/by-uid/${own.metadata.uid}`, 'DELETE')).status,
      204,
    );
  });

  test('an entity that its source still names comes back', async () => {
    const first = await until('the entity', () => entity('api/default/orders'));
    assert.equal(
      (await call(`/catalog/entities/by-uid/${first.metadata.uid}`, 'DELETE')).status,
      204,
    );
    // The answer comes before the change is visible. Afterwards, the entity gets a new id.
    await until('it is back with a new id', async () => {
      const second = await entity('api/default/orders');
      return second && second.metadata.uid !== first.metadata.uid ? true : undefined;
    });
  });

  test('a deleted repository disappears from the catalog', async () => {
    assert.ok(await entity('component/default/stock-list'));
    rmSync(join(repositories, 'stock-list'), { recursive: true });
    await until('it is gone', async () =>
      (await entity('component/default/stock-list')) ? undefined : true,
    );
  });

  test('a user outside of the platform team cannot refresh the scores', async () => {
    assert.equal((await call('/scorecard/refresh', 'POST')).status, 403);
  });
});
