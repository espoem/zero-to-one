import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { GlideClient, GlideReturnType } from '@valkey/valkey-glide';
import { PathTree } from '../lib/02-path-tree.ts';
import { RankedTree } from '../lib/02-ranked-tree.ts';
import { openClient, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (skip) return;
  client = await openClient({ requestTimeout: 5000 });
  await client.flushall();
});
after(() => client?.close());

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);
const encoding = (key: string) => client.objectEncoding(key);

test('small collections are packed, large ones get an index', { skip }, async () => {
  await client.hset('h', { name: 'Ada' });
  await client.sadd('numbers', ['1', '2']);
  await client.sadd('words', ['a']);
  await client.zadd('z', { a: 1 });
  assert.deepEqual(await Promise.all(['h', 'numbers', 'words', 'z'].map(encoding)), [
    'listpack',
    'intset',
    'listpack',
    'listpack',
  ]);

  await client.hset('h', { name: 'x'.repeat(65) });
  await client.sadd('numbers', ['three']);
  await client.sadd(
    'words',
    Array.from({ length: 129 }, (_, i) => `w${i}`),
  );
  await client.zadd('z', Object.fromEntries(Array.from({ length: 129 }, (_, i) => [`m${i}`, i])));
  assert.deepEqual(await Promise.all(['h', 'numbers', 'words', 'z'].map(encoding)), [
    'hashtable',
    'listpack',
    'hashtable',
    'btree',
  ]);
});

test('a collection does not go back to the packed form', { skip }, async () => {
  await send('ZREMRANGEBYRANK', 'z', '1', '-1');
  assert.equal(await client.zcard('z'), 1);
  assert.equal(await encoding('z'), 'btree');
});

test('strings have three forms, and a change can lose the best one', { skip }, async () => {
  await client.mset({ n: '42', short: 'hello', long: 'x'.repeat(200) });
  assert.deepEqual(await Promise.all(['n', 'short', 'long'].map(encoding)), [
    'int',
    'embstr',
    'raw',
  ]);
  await client.append('n', '0');
  assert.equal(await client.get('n'), '420');
  assert.equal(await encoding('n'), 'raw');
});

test('the tree of the module ranks like ZRANK', { skip }, async () => {
  type Entry = { score: number; member: string };
  const tree = new RankedTree<Entry>(
    (a, b) => a.score - b.score || Buffer.compare(Buffer.from(a.member), Buffer.from(b.member)),
    5,
  );
  const entries = Array.from({ length: 500 }, (_, i) => ({
    score: (i * 7919) % 50,
    member: `m${i}`,
  }));
  await client.del(['board']);
  await client.zadd(
    'board',
    Object.fromEntries(entries.map(({ member, score }) => [member, score])),
  );
  entries.forEach((entry) => tree.insert(entry));
  const range = await send('ZRANGE', 'board', '0', '-1');
  assert.deepEqual(
    range,
    entries.map((_, rank) => tree.at(rank)?.member),
  );
  assert.equal(await client.zrank('board', 'm250'), tree.rankOf(entries[250]!));
});

test('path hashes find the nearest record like the tree of the module', { skip }, async () => {
  const tree = new PathTree<string>();
  for (const [path, backend] of [
    ['', 'default'],
    ['app', 'main'],
    ['app/api', 'api'],
  ] as const) {
    tree.set(path, backend);
    await send('PHSET', 'routes', path, 'FIELDS', '1', 'backend', backend);
  }
  for (const query of ['app/api/v1', 'apple', 'other']) {
    const reply = await send('PHPREFIXES', 'routes', query, 'COUNT', '1', 'FIELDS', '1', 'backend');
    const nearest = tree.longestPrefix(query)!;
    assert.deepEqual(reply, [[nearest.path, [nearest.value]]], query);
  }
  assert.equal(await encoding('routes'), 'pathhash');
});

test('a HyperLogLog counts a million visitors in 12 KB with a small error', { skip }, async () => {
  for (let start = 0; start < 1_000_000; start += 100_000) {
    await send(
      'EVAL',
      "for i = ARGV[1], ARGV[1] + 99999, 1000 do local t = {} for j = i, i + 999 do t[#t + 1] = 'u' .. j end server.call('PFADD', KEYS[1], unpack(t)) end",
      '1',
      'visitors',
      String(start),
    );
  }
  const estimate = Number(await send('PFCOUNT', 'visitors'));
  assert.ok(Math.abs(estimate - 1_000_000) < 25_000, String(estimate));
  assert.equal(await client.strlen('visitors'), 12_304);
});

test('one bit in the far distance reserves all memory before it', { skip }, async () => {
  await client.setbit('seen', 80_000_000, 1);
  assert.equal(await client.strlen('seen'), 10_000_001);
});

test('ZRANGE with XX tells an empty result from a missing key', { skip }, async () => {
  assert.deepEqual(await send('ZRANGE', 'no-such-key', '0', '-1'), []);
  assert.equal(await send('ZRANGE', 'no-such-key', '0', '-1', 'XX'), null);
  assert.equal(await send('SISMEMBER', 'no-such-key', 'a', 'XX'), -1);
});

test('memory per small object: one hash is cheaper than many strings', { skip }, async () => {
  const used = async () =>
    Number(/used_memory:(\d+)/.exec(String(await send('INFO', 'memory')))![1]);
  const cost = async (fill: string) => {
    await send('FLUSHALL', 'SYNC');
    const start = await used();
    await send('EVAL', fill, '0');
    return Math.round(((await used()) - start) / 10_000);
  };
  const strings = await cost(
    "for i = 1, 10000 do for j = 1, 5 do server.call('SET', 'user:' .. i .. ':field' .. j, 'value' .. j) end end",
  );
  const hashes = await cost(
    "for i = 1, 10000 do server.call('HSET', 'user:' .. i, 'field1', 'value1', 'field2', 'value2', 'field3', 'value3', 'field4', 'value4', 'field5', 'value5') end",
  );
  console.log(`bytes per user: ${strings} as strings, ${hashes} as a hash`);
  assert.ok(hashes < strings * 0.7);
});
