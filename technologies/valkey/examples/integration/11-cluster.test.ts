import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { GlideClusterClient } from '@valkey/valkey-glide';
import { type Reply, ReplyError } from '../lib/01-resp.ts';
import { ask } from '../lib/10-sentinel.ts';
import { keySlot } from '../lib/11-key-slot.ts';
import { docker, host, skipWithout } from './support.ts';

const container = 'zto-valkey-cluster';
const ports = [7201, 7202, 7203, 7204, 7205, 7206];
const skip = await skipWithout(7201);

let client: GlideClusterClient;
before(async () => {
  if (skip) return;
  client = await GlideClusterClient.createClient({
    addresses: ports.map((port) => ({ host, port })),
    requestTimeout: 5000,
  });
});
beforeEach(async () => {
  if (!skip) await client.flushall();
});
after(() => client?.close());

const to = (port: number, ...command: string[]) => ask({ host, port }, ...command);

/** Like valkey-cli -c: sends the command again to the server that MOVED names. */
async function follow(port: number, ...command: string[]): Promise<Reply | undefined> {
  const reply = await to(port, ...command);
  const moved = reply instanceof ReplyError && /^MOVED \d+ .*:(\d+)$/.exec(reply.message);
  return moved ? to(Number(moved[1]), ...command) : reply;
}

async function until(what: string, condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 300; i += 1) {
    if (await condition().catch(() => false)) return;
    await sleep(50);
  }
  throw new Error(`timed out waiting until ${what}`);
}

/** The primary of a slot, as the servers see it. */
async function primaryOf(slot: number, askPort: number): Promise<{ port: number; id: string }> {
  const ranges = (await to(askPort, 'CLUSTER', 'SLOTS')) as [number, number, Reply[]][];
  const [, , node] = ranges.find(([from, last]) => from <= slot && slot <= last) ?? [];
  return { port: Number(node?.[1]), id: String(node?.[2]) };
}

test('our function finds the same slots as the server', { skip }, async () => {
  const keys = ['foo', 'user:1', '{user:1}:cart', 'a{}{b}', 'příliš {žluťoučký} kůň', '{{x}}'];
  for (const key of keys) assert.equal(await to(7201, 'CLUSTER', 'KEYSLOT', key), keySlot(key));
});

test('a wrong server answers MOVED, and a cluster client follows', { skip }, async () => {
  const owner = await primaryOf(keySlot('foo'), 7201);
  const other = [7201, 7202, 7203].find((port) => port !== owner.port) ?? 0;
  const reply = await to(other, 'GET', 'foo');
  assert.ok(reply instanceof ReplyError);
  assert.equal(reply.message, `MOVED 12182 127.0.0.1:${owner.port}`);
  assert.equal(await client.set('foo', 'bar'), 'OK');
  assert.equal(await follow(other, 'GET', 'foo'), 'bar');
});

test('one command cannot use keys of two slots', { skip }, async () => {
  const reply = await to(7201, 'MSET', 'a', '1', 'b', '2');
  assert.ok(reply instanceof ReplyError && reply.message.startsWith('CROSSSLOT'));
  assert.equal(await follow(7201, 'MSET', '{t}a', '1', '{t}b', '2'), 'OK');
});

test('CLUSTERSCAN finds the keys of all servers', { skip }, async () => {
  const names = Array.from({ length: 200 }, (_, i) => `key:${i}`);
  await Promise.all(names.map((name) => client.set(name, '1')));
  assert.ok(Number(await to(7201, 'DBSIZE')) < 200, 'one server has only a part');
  const found = new Set<string>();
  // One slot after the other would need 16,384 calls, so ask only for the slots that we know.
  for (const slot of new Set(names.map(keySlot))) {
    let cursor = '0';
    do {
      const reply = await follow(7201, 'CLUSTERSCAN', cursor, 'SLOT', String(slot));
      assert.ok(Array.isArray(reply), String(reply));
      cursor = String(reply[0]);
      for (const key of reply[1] as string[]) found.add(key);
    } while (cursor !== '0');
  }
  assert.equal(found.size, 200);
});

test('a cluster can have several databases', { skip }, async () => {
  const other = await GlideClusterClient.createClient({
    addresses: [{ host, port: 7201 }],
    databaseId: 2,
    requestTimeout: 5000,
  });
  await other.set('foo', 'in 2');
  assert.equal(await client.get('foo'), null);
  assert.equal(await other.get('foo'), 'in 2');
  other.close();
});

test('slots move while clients write, and no write is lost', { skip }, async () => {
  const slot = keySlot('{n}');
  const source = await primaryOf(slot, 7201);
  const target = await primaryOf((slot + 8192) % 16_384, 7201);
  assert.notEqual(source.port, target.port);
  await client.mset(Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`{n}:${i}`, 'x'])));

  let moving = true;
  let confirmed = 0;
  const writers = Array.from({ length: 10 }, async () => {
    while (moving) {
      await client.incr('{n}:count');
      confirmed += 1;
    }
  });
  const range = [String(slot), String(slot)];
  const started = await to(
    source.port,
    'CLUSTER',
    'MIGRATESLOTS',
    'SLOTSRANGE',
    ...range,
    'NODE',
    target.id,
  );
  assert.equal(started, 'OK');
  await until(
    'the slot has moved',
    async () => (await primaryOf(slot, source.port)).port === target.port,
  );
  await sleep(100);
  moving = false;
  await Promise.all(writers);

  assert.equal(await client.get('{n}:count'), String(confirmed));
  assert.equal(await to(target.port, 'CLUSTER', 'COUNTKEYSINSLOT', String(slot)), 2001);
  console.log(`${confirmed} writes were confirmed during the migration`);
});

test('a replica takes over the slots of a dead primary', { skip }, async () => {
  const slot = keySlot('foo');
  await client.set('foo', 'bar');
  const old = await primaryOf(slot, 7201);
  const witness = ports.find((port) => port !== old.port) ?? 0;
  // A replica that has not finished its first copy would never take over.
  await until('the replica has the data', async () =>
    /state=online/.test(String(await to(old.port, 'INFO', 'replication'))),
  );
  assert.equal(await to(old.port, 'WAIT', '1', '2000'), 1);
  const start = Date.now();
  docker('exec', container, 'sh', '-c', `kill -KILL $(cat /data/${old.port}.pid)`);
  await until(
    'there is a new primary',
    async () => (await primaryOf(slot, witness)).port !== old.port,
  );
  console.log(`new primary after ${Date.now() - start} ms`);
  await until('the client has found it', async () => (await client.get('foo')) === 'bar');
  assert.equal(await client.set('foo', 'baz'), 'OK');
  docker('exec', container, 'valkey-server', `/data/${old.port}.conf`);
});
