// Module 02 (integration): OBJECT ENCODING transitions, one-way conversions, type errors,
// hash field expiration (7.4+) and HGETEX (8.0+).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cmp, connect, needDedicated, needVersion, k, shutdown } from './harness.ts';
import { DEFAULTS, HashModel, SetModel, ZSetModel } from '../lib/encoding.ts';

after(shutdown);

test('string encodings match the model: int, embstr, raw', async (t) => {
  const h = await connect(t);
  if (!h) return;
  // In Redis 8+, string embedding in the dictionary entry (kvobj) couples key and value length:
  // key_len + val_len <= 41. A long key name (such as the harness prefix) forces even short strings
  // into raw. We use a 1-byte key name 's' to test the embedding mechanics.
  const shortKey = 's';
  await h.c.sendCommand(['SET', shortKey, '12345']);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'int');

  await h.c.sendCommand(['SET', shortKey, '007']);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'embstr');

  // Length boundary: Redis 8 kvobj embeds when key_len + val_len <= 41 (val <= 40 for 1-byte key).
  // Valkey 9 embeds up to 128 bytes (2 cache lines); Redis 7 embedded up to 44 bytes regardless of key.
  if (h.server.flavour === 'redis' && h.server.version.startsWith('8.')) {
    await h.c.sendCommand(['SET', shortKey, 'x'.repeat(40)]);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'embstr');
    await h.c.sendCommand(['SET', shortKey, 'x'.repeat(41)]);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'raw');

    // Long key (>40 bytes) forces raw encoding even for short strings in Redis 8
    const longKey = k(t, 'longkey_exceeding_kvobj_embedding_limit');
    await h.c.sendCommand(['SET', longKey, '007']);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', longKey]), 'raw');
  } else if (h.server.flavour === 'valkey') {
    await h.c.sendCommand(['SET', shortKey, 'x'.repeat(44)]);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'embstr');
  } else {
    await h.c.sendCommand(['SET', shortKey, 'x'.repeat(44)]);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'embstr');
    await h.c.sendCommand(['SET', shortKey, 'x'.repeat(45)]);
    assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'raw');
  }

  // APPEND always produces a raw (modifiable) string, even when short.
  await h.c.sendCommand(['SET', shortKey, 'ab']);
  await h.c.sendCommand(['APPEND', shortKey, 'c']);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', shortKey]), 'raw');
});

test('hash: listpack -> hashtable at 513 fields, and no conversion back after HDEL', async (t) => {
  const h = await connect(t);
  if (!h) return;
  const key = k(t, 'h');
  await h.c.sendCommand(['DEL', key]);
  const model = new HashModel();
  const args: string[] = [];
  for (let i = 0; i < 512; i++) {
    args.push(`f${i}`, 'v');
    model.hset(`f${i}`, 'v');
  }
  await h.c.sendCommand(['HSET', key, ...args]);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), model.encoding);
  assert.equal(model.encoding, 'listpack');
  await h.c.sendCommand(['HSET', key, 'extra', 'v']);
  model.hset('extra', 'v');
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'hashtable');
  const del: string[] = [];
  for (let i = 0; i < 500; i++) del.push(`f${i}`);
  await h.c.sendCommand(['HDEL', key, ...del]);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'hashtable');
});

test('set: intset -> listpack (7.2+) -> hashtable', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '7.2.0', { valkey: '8.0.0' })) return;
  const key = k(t, 's');
  await h.c.sendCommand(['DEL', key]);
  const m = new SetModel();
  await h.c.sendCommand(['SADD', key, '1', '2', '3']);
  ['1', '2', '3'].forEach((x) => m.sadd(x));
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'intset');
  await h.c.sendCommand(['SADD', key, 'apple']);
  m.sadd('apple');
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), m.encoding);
  const many = Array.from({ length: 200 }, (_, i) => `m${i}`);
  await h.c.sendCommand(['SADD', key, ...many]);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'hashtable');
});

test('zset: listpack -> btree (8.12+) or skiplist at 129 members', async (t) => {
  const h = await connect(t);
  if (!h) return;
  const key = k(t, 'z');
  await h.c.sendCommand(['DEL', key]);
  // Valkey uses a B+ tree since 9.2, Redis since 8.12.
  const tree = cmp(h.server.version, h.server.flavour === 'valkey' ? '9.2.0' : '8.12.0') >= 0;
  const m = new ZSetModel(DEFAULTS, tree ? 'btree' : 'skiplist');
  const args: string[] = [];
  for (let i = 0; i < 128; i++) {
    args.push(String(i), `m${i}`);
    m.zadd(`m${i}`, i);
  }
  await h.c.sendCommand(['ZADD', key, ...args]);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'listpack');
  await h.c.sendCommand(['ZADD', key, '999', 'm128']);
  m.zadd('m128', 999);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), m.encoding);
  // Ties order by member bytes.
  await h.c.sendCommand(['ZADD', key, '5000', 'b', '5000', 'a']);
  assert.deepEqual(await h.c.sendCommand(['ZRANGE', key, '-2', '-1']), ['a', 'b']);
});

test('list: small lists are listpack (7.2+), large ones quicklist', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '7.2.0', { valkey: '8.0.0' })) return;
  const key = k(t, 'l');
  await h.c.sendCommand(['DEL', key]);
  await h.c.sendCommand(['RPUSH', key, 'a', 'b']);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'listpack');
  await h.c.sendCommand(['RPUSH', key, ...Array.from({ length: 200 }, () => 'x'.repeat(100))]);
  assert.equal(await h.c.sendCommand(['OBJECT', 'ENCODING', key]), 'quicklist');
});

test('negative: WRONGTYPE when a command meets a key of another type', async (t) => {
  const h = await connect(t);
  if (!h) return;
  await h.c.sendCommand(['SET', k(t, 'str'), 'v']);
  await assert.rejects(h.c.sendCommand(['LPUSH', k(t, 'str'), 'x']), /WRONGTYPE/);
  await assert.rejects(h.c.sendCommand(['INCR', k(t, 'str')]), /not an integer/);
});

test('negative: an empty collection does not exist: the key disappears with its last element', async (t) => {
  const h = await connect(t);
  if (!h) return;
  const key = k(t, 'set');
  await h.c.sendCommand(['SADD', key, 'only']);
  await h.c.sendCommand(['SREM', key, 'only']);
  assert.equal(await h.c.sendCommand(['EXISTS', key]), 0);
});

test('hash field expiration: HEXPIRE (7.4+) removes one field, not the key', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '7.4.0', { valkey: '9.0.0' })) return;
  const key = k(t, 'hfe');
  await h.c.sendCommand(['DEL', key]);
  await h.c.sendCommand(['HSET', key, 'session', 's1', 'profile', 'p1']);
  assert.deepEqual(await h.c.sendCommand(['HPEXPIRE', key, '50', 'FIELDS', '1', 'session']), [1]);
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual(await h.c.sendCommand(['HGETALL', key]), ['profile', 'p1']);
});

test('HGETEX (8.0+) reads a field and sets its TTL atomically', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '8.0.0', { valkey: '9.0.0' })) return;
  const key = k(t, 'hgetex');
  await h.c.sendCommand(['DEL', key]);
  await h.c.sendCommand(['HSET', key, 'f', 'v']);
  assert.deepEqual(await h.c.sendCommand(['HGETEX', key, 'EX', '100', 'FIELDS', '1', 'f']), ['v']);
  const ttl = (await h.c.sendCommand(['HTTL', key, 'FIELDS', '1', 'f'])) as number[];
  assert.ok(ttl[0]! > 0 && ttl[0]! <= 100);
});

test('set member expiration: SEXPIRE (8.12+) removes one member, and SADD keeps the TTL', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '8.12.0')) return;
  const key = k(t, 'online');
  const run = (...args: string[]) => h.c.sendCommand([args[0]!, key, ...args.slice(1)]);
  await h.c.sendCommand(['DEL', key]);
  await run('SADD', 'ada', 'bob');
  assert.deepEqual(await run('SPEXPIRE', '60', 'MEMBERS', '2', 'ada', 'nobody'), [1, -2]);
  assert.equal(await run('SADD', 'ada'), 0); // unlike HSET on a hash field, this keeps the TTL
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual(await run('SMEMBERS'), ['bob']);
  // SADDEX writes the member and its TTL together, also for a member that is already there.
  await run('SADDEX', 'EX', '100', 'MEMBERS', '1', 'bob');
  const [ttl] = (await run('STTL', 'MEMBERS', '1', 'bob')) as unknown as number[];
  assert.ok(ttl! > 0 && ttl! <= 100);
  assert.deepEqual(await run('SPERSIST', 'MEMBERS', '1', 'bob'), [1]);
});

test('ZMOVE (8.12+) takes due members into another sorted set in one step', async (t) => {
  const h = await connect(t);
  if (!h || !needVersion(t, h.server, '8.12.0')) return;
  const [due, running] = [k(t, 'due'), k(t, 'running')];
  await h.c.sendCommand(['DEL', due, running]);
  await h.c.sendCommand(['ZADD', due, '10', 'a', '20', 'b', '99', 'later']);
  const moved = await h.c.sendCommand(['ZMOVE', due, running, 'BYSCORE', '-inf', '50']);
  assert.deepEqual(moved, [
    ['a', '10'],
    ['b', '20'],
  ]);
  assert.deepEqual(await h.c.sendCommand(['ZRANGE', due, '0', '-1']), ['later']);
  assert.deepEqual(await h.c.sendCommand(['ZRANGE', running, '0', '-1']), ['a', 'b']);
  assert.equal(await h.c.sendCommand(['ZMOVE', due, running, 'BYSCORE', '-inf', '50']), null);
});

test('a roaring bitmap (8.12+) stores one far bit in little memory, and it is no string', async (t) => {
  const h = await connect(t);
  if (!h || !needDedicated(t, h.server) || !needVersion(t, h.server, '8.12.0')) return;
  const { c, defer } = h;
  const [plain, roaring] = [k(t, 'plain'), k(t, 'roaring')];
  await c.sendCommand(['DEL', plain, roaring]);
  await c.sendCommand(['SETBIT', plain, '80000000', '1']);
  assert.equal(await c.sendCommand(['TYPE', plain]), 'string');
  assert.ok(Number(await c.sendCommand(['MEMORY', 'USAGE', plain])) > 10_000_000);
  await c.sendCommand(['CONFIG', 'SET', 'bitmap-default-roaring', 'yes']);
  defer(() => c.sendCommand(['CONFIG', 'SET', 'bitmap-default-roaring', 'no']));
  await c.sendCommand(['SETBIT', roaring, '80000000', '1']);
  assert.equal(await c.sendCommand(['TYPE', roaring]), 'bitmap');
  assert.ok(Number(await c.sendCommand(['MEMORY', 'USAGE', roaring])) < 1_000);
  await assert.rejects(c.sendCommand(['GET', roaring]), /WRONGTYPE/);
  // The next write converts the old string in place.
  await c.sendCommand(['SETBIT', plain, '1', '1']);
  assert.equal(await c.sendCommand(['TYPE', plain]), 'bitmap');
  assert.deepEqual(await c.sendCommand(['BITRANGEINTARRAY', plain, '0', '-1']), [1, 80_000_000]);
});
