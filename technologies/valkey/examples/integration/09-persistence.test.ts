import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { type GlideClient, InfoOptions } from '@valkey/valkey-glide';
import { docker, host, openClient, skipWithout } from './support.ts';

const servers = {
  durable: { port: 6381, container: 'zto-valkey-durable' },
  snapshot: { port: 6382, container: 'zto-valkey-snapshot' },
} as const;
type Server = keyof typeof servers;

const skip =
  (await skipWithout(servers.durable.port)) || (await skipWithout(servers.snapshot.port));

const clients = new Map<Server, GlideClient>();
beforeEach(async () => {
  if (skip) return;
  for (const server of ['durable', 'snapshot'] as const) {
    clients.set(server, await connect(server));
    await to(server).flushall();
  }
});
afterEach(() => {
  for (const client of clients.values()) client.close();
});

const connect = (server: Server): Promise<GlideClient> =>
  openClient({ addresses: [{ host, port: servers[server].port }], requestTimeout: 5000 });

function to(server: Server): GlideClient {
  const client = clients.get(server);
  assert.ok(client);
  return client;
}

async function until(what: string, condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    if (await condition()) return;
    await sleep(25);
  }
  throw new Error(`timed out waiting until ${what}`);
}

/** Ends the process without a chance to save anything, and starts it again. */
async function crash(server: Server): Promise<void> {
  to(server).close();
  docker('kill', '--signal', 'KILL', servers[server].container);
  docker('start', servers[server].container);
  await until(`${server} is back`, async () => {
    try {
      const client = await connect(server);
      clients.set(server, client);
      return (await client.ping()) === 'PONG';
    } catch {
      return false;
    }
  });
}

async function persistence(server: Server, field: string): Promise<string | undefined> {
  const info = String(await to(server).info([InfoOptions.Persistence]));
  return new RegExp(`^${field}:(.*?)\\r?$`, 'm').exec(info)?.[1];
}

const isIdle = async (server: Server): Promise<boolean> =>
  (await persistence(server, 'rdb_bgsave_in_progress')) === '0' &&
  (await persistence(server, 'aof_rewrite_in_progress')) === '0' &&
  (await persistence(server, 'aof_rewrite_scheduled')) === '0';

test('with snapshots a crash loses everything since the last one', { skip }, async () => {
  const client = to('snapshot');
  await client.set('before', '1');
  await client.customCommand(['SAVE']);
  await client.set('after', '1');
  await crash('snapshot');
  assert.equal(await to('snapshot').get('before'), '1');
  assert.equal(await to('snapshot').get('after'), null);
});

test('with the log a crashed process loses nothing', { skip }, async () => {
  const client = to('durable');
  await Promise.all(Array.from({ length: 500 }, () => client.incr('n')));
  await crash('durable');
  assert.equal(await to('durable').get('n'), '500');
});

test('WAITAOF tells when the write is on the disk', { skip }, async () => {
  const client = to('durable');
  await client.set('order', 'paid');
  assert.deepEqual(await client.customCommand(['WAITAOF', '1', '0', '3000']), [1, 0]);
});

test('a rewrite makes the log short, and the data stay the same', { skip }, async () => {
  const client = to('durable');
  await until('the server is idle', () => isIdle('durable'));
  await client.customCommand(['BGREWRITEAOF']);
  await until('the rewrite is done', () => isIdle('durable'));
  for (let i = 0; i < 20; i += 1) {
    await Promise.all(Array.from({ length: 500 }, () => client.incr('n')));
  }
  const size = async () => Number(await persistence('durable', 'aof_current_size'));
  const long = await size();
  await client.customCommand(['BGREWRITEAOF']);
  await client.incr('n');
  await until('the rewrite is done', () => isIdle('durable'));
  const short = await size();
  assert.ok(long > 200_000 && short < 1000, `${long} -> ${short}`);
  await crash('durable');
  assert.equal(await to('durable').get('n'), '10001');
});

test('a snapshot can be taken without fork()', { skip }, async () => {
  const client = to('durable');
  await client.set('k', 'v');
  await until('the server is idle', () => isIdle('durable'));
  await client.customCommand(['BGSAVE']);
  await until('it is saved', () => isIdle('durable'));
  assert.equal(await persistence('durable', 'rdb_last_bgsave_type'), 'forkless');
  assert.equal(await persistence('durable', 'rdb_last_bgsave_status'), 'ok');
});

test('a server that cannot save refuses writes', { skip }, async () => {
  const client = to('snapshot');
  const { container } = servers.snapshot;
  await client.set('k', 'v');
  docker('exec', '-u', '0', container, 'chmod', '555', '/data');
  try {
    await client.customCommand(['BGSAVE']);
    await until(
      'it has failed',
      async () => (await persistence('snapshot', 'rdb_last_bgsave_status')) === 'err',
    );
    await assert.rejects(client.set('k', 'v2'), /MISCONF/);
    assert.equal(await client.get('k'), 'v', 'reading still works');
  } finally {
    docker('exec', '-u', '0', container, 'chmod', '755', '/data');
  }
  await client.customCommand(['BGSAVE']);
  await until('it is saved', () => isIdle('snapshot'));
  assert.equal(await client.set('k', 'v2'), 'OK');
});

test('a server that is started with a new log ignores the old snapshot', { skip }, async () => {
  await to('snapshot').set('k', 'v');
  await to('snapshot').customCommand(['SAVE']);
  const script = `
    rm -rf /tmp/copy && mkdir /tmp/copy && cp /data/dump.rdb /tmp/copy/
    count() {
      valkey-server --port 7000 --dir /tmp/copy --daemonize yes "$@" > /dev/null
      until valkey-cli -p 7000 ping > /dev/null 2>&1; do sleep 0.05; done
      valkey-cli -p 7000 dbsize
      valkey-cli -p 7000 shutdown nosave
      while valkey-cli -p 7000 ping > /dev/null 2>&1; do sleep 0.05; done
    }
    count --appendonly no; count --appendonly yes`;
  const answers = docker('exec', servers.snapshot.container, 'sh', '-c', script).split(/\s+/);
  assert.deepEqual(answers, ['1', '0']);
});
