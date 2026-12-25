import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { type GlideClient, InfoOptions } from '@valkey/valkey-glide';
import { ReplyError } from '../lib/01-resp.ts';
import { type Address, ask, findPrimary } from '../lib/10-sentinel.ts';
import { docker, host, openClient, skipWithout } from './support.ts';

const container = 'zto-valkey-sentinel';
const sentinels = [26379, 26380, 26381].map((port) => ({ host, port }));
const skip = (await skipWithout(26379)) || (await skipWithout(7101));

const connectTo = (port: number): Promise<GlideClient> =>
  openClient({ addresses: [{ host, port }], requestTimeout: 3000 });
let primary: GlideClient;
before(async () => {
  if (!skip) primary = await connectTo(7101);
});
after(() => primary?.close());

const to = (port: number, ...command: string[]) => ask({ host, port }, ...command);

/** Sends a signal to one server: STOP freezes it, CONT lets it go on, KILL ends it. */
const signal = (name: 'STOP' | 'CONT' | 'KILL', port: number): string =>
  docker('exec', container, 'sh', '-c', `kill -${name} $(cat /data/${port}.pid)`);

async function until(what: string, condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 300; i += 1) {
    if (await condition().catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting until ${what}`);
}

async function info(section: InfoOptions, field: string): Promise<string> {
  const text = String(await primary.info([section]));
  return new RegExp(`^${field}:(.*?)\\r?$`, 'm').exec(text)?.[1] ?? '';
}

test('a replica has the data and refuses writes', { skip }, async () => {
  await until(
    'both replicas are connected',
    async () => (await info(InfoOptions.Replication, 'connected_slaves')) === '2',
  );
  await primary.set('k', 'v');
  assert.equal(await primary.wait(2, 2000), 2);
  assert.equal(await to(7102, 'GET', 'k'), 'v');
  const refused = await to(7102, 'SET', 'k', 'x');
  assert.ok(refused instanceof ReplyError && refused.message.startsWith('READONLY'));
});

test('a short interruption needs no full copy', { skip }, async () => {
  const count = (field: string) => info(InfoOptions.Stats, field).then(Number);
  const [full, partial] = [await count('sync_full'), await count('sync_partial_ok')];
  await primary.customCommand(['CLIENT', 'KILL', 'TYPE', 'replica']);
  await primary.set('during', '1');
  await until('they are back', async () => (await count('sync_partial_ok')) === partial + 2);
  assert.equal(await count('sync_full'), full);
  assert.equal(await primary.wait(2, 2000), 2);
  assert.equal(await to(7103, 'GET', 'during'), '1');
});

test('WAIT and min-replicas-to-write show that the replicas are away', { skip }, async () => {
  signal('STOP', 7102);
  signal('STOP', 7103);
  try {
    await primary.set('alone', '1');
    assert.equal(await primary.wait(1, 300), 0, 'the write is confirmed, but nobody has it');
    await primary.configSet({ 'min-replicas-to-write': '1', 'min-replicas-max-lag': '1' });
    await until('the primary refuses writes', async () => {
      try {
        await primary.set('alone', '2');
        return false;
      } catch (error) {
        return /NOREPLICAS/.test(String(error));
      }
    });
  } finally {
    signal('CONT', 7102);
    signal('CONT', 7103);
    await primary.configSet({ 'min-replicas-to-write': '0' });
  }
  await until('both replicas are back', async () => (await primary.wait(2, 500)) === 2);
});

test('Sentinel promotes a replica, and a confirmed write is lost', { skip }, async () => {
  assert.equal((await findPrimary(sentinels, 'shop')).port, 7101);
  await until('Sentinel sees both replicas', async () => {
    const seen = docker(
      'exec',
      container,
      'valkey-cli',
      '-p',
      '26379',
      'sentinel',
      'replicas',
      'shop',
    );
    return seen.match(/^flags\r?\n(.*)$/gm)?.every((flags) => flags.endsWith('\nslave')) ?? false;
  });
  const start = Date.now();
  // The network to the replicas breaks. The client still gets its OK for the write.
  signal('STOP', 7102);
  signal('STOP', 7103);
  await primary.customCommand(['CLIENT', 'KILL', 'TYPE', 'replica']);
  assert.equal(await primary.set('lost', '1'), 'OK');
  primary.close();
  signal('KILL', 7101);
  signal('CONT', 7102);
  signal('CONT', 7103);

  let next: Address = { host, port: 7101 };
  await until('there is a new primary', async () => {
    next = await findPrimary(sentinels, 'shop');
    return next.port !== 7101;
  });
  console.log(`new primary ${next.port} after ${Date.now() - start} ms`);
  assert.equal(await ask(next, 'GET', 'lost'), null);
  assert.equal(await ask(next, 'GET', 'k'), 'v');
  assert.equal(await ask(next, 'SET', 'after', '1'), 'OK');

  docker('exec', container, 'valkey-server', '/data/7101.conf');
  await until('the old primary is a replica', async () => {
    const role = await to(7101, 'ROLE');
    return Array.isArray(role) && role[0] === 'slave' && role[3] === 'connected';
  });
  assert.equal(await to(7101, 'GET', 'after'), '1');
});
