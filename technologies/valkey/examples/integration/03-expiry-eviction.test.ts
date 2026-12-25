import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { type GlideClient, type GlideReturnType, InfoOptions } from '@valkey/valkey-glide';
import { openClient, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (skip) return;
  client = await openClient({ requestTimeout: 5000 });
});
beforeEach(async () => {
  if (skip) return;
  await client.configSet({ maxmemory: '0', 'maxmemory-policy': 'noeviction' });
  await client.flushall();
  await client.configResetStat();
});
after(async () => {
  await client?.configSet({ maxmemory: '0', 'maxmemory-policy': 'noeviction' });
  client?.close();
});

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);
async function info(name: string): Promise<string> {
  const text = String(await client.info([InfoOptions.Memory, InfoOptions.Stats]));
  return new RegExp(`^${name}:(.*)$`, 'm').exec(text)?.[1]?.trim() ?? 'missing';
}

test('a plain SET removes the expiry time, KEEPTTL and INCR keep it', { skip }, async () => {
  await send('SET', 'k', '1', 'EX', '100');
  await send('INCR', 'k');
  assert.ok(Number(await client.ttl('k')) > 90);
  await send('SET', 'k', '5', 'KEEPTTL');
  assert.ok(Number(await client.ttl('k')) > 90);
  await send('SET', 'k', '6');
  assert.equal(await client.ttl('k'), -1);
  assert.equal(await client.ttl('missing'), -2);
});

test('EXPIRE with GT never makes the life of a key shorter', { skip }, async () => {
  await send('SET', 'k', 'v', 'EX', '100');
  assert.equal(await send('EXPIRE', 'k', '10', 'GT'), false);
  assert.equal(await send('EXPIRE', 'k', '200', 'GT'), true);
  // No expiry time counts as endless, so nothing is greater.
  await send('PERSIST', 'k');
  assert.equal(await send('EXPIRE', 'k', '200', 'GT'), false);
});

test('one field can expire, and HSET makes it permanent again', { skip }, async () => {
  await send('HSET', 'session', 'user', 'ada', 'code', '1234', 'other', 'x');
  assert.deepEqual(await send('HPEXPIRE', 'session', '40', 'FIELDS', '2', 'code', 'other'), [1, 1]);
  await send('HSET', 'session', 'other', 'y');
  await sleep(60);
  assert.deepEqual(await send('HMGET', 'session', 'user', 'code', 'other'), ['ada', null, 'y']);
  assert.deepEqual(await send('HTTL', 'session', 'FIELDS', '2', 'user', 'other'), [-1, -1]);
});

test('an expired key is gone at once, and the cycle frees the rest', { skip }, async () => {
  await send('EVAL', `for i = 1, 20000 do redis.call('SET', 'k' .. i, 'v', 'PX', 300) end`, '0');
  await sleep(320);
  assert.equal(await client.get('k1'), null);
  for (let i = 0; i < 40 && Number(await client.dbsize()) > 0; i += 1) await sleep(50);
  assert.equal(await client.dbsize(), 0);
  assert.equal(await info('expired_keys'), '20000');
});

test('without eviction a full server refuses writes, but it still reads', { skip }, async () => {
  await send('SET', 'k', 'v');
  await client.configSet({ maxmemory: '1' });
  await assert.rejects(send('SET', 'other', 'v'), /OOM: command not allowed/);
  assert.equal(await client.get('k'), 'v');
  assert.equal(await client.del(['k']), 1);
});

test('volatile policies refuse writes if no key has an expiry time', { skip }, async () => {
  await send('SET', 'k', 'v');
  await client.configSet({ maxmemory: '1', 'maxmemory-policy': 'volatile-lru' });
  await assert.rejects(send('SET', 'other', 'v'), /OOM: command not allowed/);
});

/** Fills the cache, reads ten keys often, and then writes many keys once. */
async function survivors(policy: string): Promise<number> {
  await client.flushall();
  await client.configSet({ 'maxmemory-policy': policy });
  const popular = Array.from({ length: 10 }, (_, i) => `popular${i}`);
  await send(
    'EVAL',
    `for i = 0, 9 do redis.call('SET', 'popular' .. i, 'v') end
     for n = 1, 2000 do for i = 0, 9 do redis.call('GET', 'popular' .. i) end end`,
    '0',
  );
  const limit = Number(await info('used_memory')) + 1_000_000;
  await client.configSet({ maxmemory: String(limit) });
  await sleep(1100); // The clock of LRU counts seconds.
  for (let part = 0; part < 100; part += 1) {
    await Promise.all(
      Array.from({ length: 100 }, (_, i) => send('SET', `scan${part}:${i}`, 'x'.repeat(500))),
    );
  }
  await client.configSet({ maxmemory: '0' });
  return Number(await client.exists(popular));
}

test('a scan pushes popular keys out of LRU, but not out of LFU', { skip }, async () => {
  const [lru, lfu] = [await survivors('allkeys-lru'), await survivors('allkeys-lfu')];
  console.log(`popular keys left: ${lru} with LRU, ${lfu} with LFU`);
  assert.ok(Number(await info('evicted_keys')) > 0);
  assert.ok(lru <= 2);
  assert.ok(lfu >= 9);
});

test('OBJECT IDLETIME needs an LRU policy, and OBJECT FREQ an LFU policy', { skip }, async () => {
  await send('SET', 'k', 'v');
  assert.equal(await send('OBJECT', 'IDLETIME', 'k'), 0);
  await assert.rejects(send('OBJECT', 'FREQ', 'k'), /LFU maxmemory policy is not selected/);
  await client.configSet({ 'maxmemory-policy': 'allkeys-lfu' });
  await send('SET', 'new', 'v');
  assert.equal(await send('OBJECT', 'FREQ', 'new'), 5);
  // The old key still has its time of access in the same 24 bits, now read as a frequency.
  console.log(`counter of a key from before the switch: ${await send('OBJECT', 'FREQ', 'k')}`);
});

test('an expiry time in the past deletes the key', { skip }, async () => {
  await send('SET', 'k', 'v');
  assert.equal(await send('EXPIREAT', 'k', '1'), true);
  assert.equal(await client.exists(['k']), 0);
});

test(
  'memory of deleted values goes back to the server, not always to the system',
  { skip },
  async () => {
    await send(
      'EVAL',
      `for i = 1, 40000 do redis.call('SET', 'k' .. i, string.rep('x', 1000)) end
     for i = 1, 40000 do if i % 8 ~= 0 then redis.call('DEL', 'k' .. i) end end`,
      '0',
    );
    await sleep(500);
    const [used, resident] = [
      Number(await info('used_memory')),
      Number(await info('used_memory_rss')),
    ];
    console.log(
      `used ${used}, resident ${resident}, ratio ${await info('mem_fragmentation_ratio')}`,
    );
    assert.ok(resident > used * 1.5);
  },
);
