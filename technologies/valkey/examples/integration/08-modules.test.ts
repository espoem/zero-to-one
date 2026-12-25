import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { type GlideClient, GlideJson, type GlideReturnType } from '@valkey/valkey-glide';
import { bundlePort, host, openClient, skipWithout } from './support.ts';

const skip = await skipWithout(bundlePort);
let client: GlideClient;
before(async () => {
  if (skip) return;
  client = await openClient({ addresses: [{ host, port: bundlePort }], requestTimeout: 10_000 });
});
beforeEach(async () => {
  if (skip) return;
  for (const index of (await send('FT._LIST')) as string[]) await send('FT.DROPINDEX', index);
  await client.flushall();
});
after(() => client?.close());

const send = (...words: (string | Buffer)[]): Promise<GlideReturnType> =>
  client.customCommand(words);

async function untilIndexed(index: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const info = JSON.stringify(await send('FT.INFO', index));
    if (/"backfill_in_progress"[^0-9]*0/.test(info)) return;
    await sleep(25);
  }
  throw new Error(`${index} is not ready`);
}

const products = [
  { name: 'Rain jacket', category: 'coats', price: 120, stock: 3, vector: [1, 0] },
  { name: 'Warm winter coat', category: 'coats', price: 240, stock: 0, vector: [0.9, 0.4] },
  { name: 'Rain boots', category: 'shoes', price: 60, stock: 9, vector: [0.4, 0.9] },
  { name: 'Running shoes', category: 'shoes', price: 90, stock: 5, vector: [0, 1] },
];

async function loadProducts(): Promise<void> {
  await send(
    ...'FT.CREATE products ON JSON PREFIX 1 product: SCHEMA'.split(' '),
    ...'$.name AS name TEXT $.category AS category TAG $.price AS price NUMERIC'.split(' '),
    ...'$.vector AS vector VECTOR FLAT 6 TYPE FLOAT32 DIM 2 DISTANCE_METRIC COSINE'.split(' '),
  );
  for (const [i, product] of products.entries()) {
    await GlideJson.set(client, `product:${i + 1}`, '$', JSON.stringify(product));
  }
}

/** The keys of a reply of FT.SEARCH, in order. */
async function search(query: string, ...options: (string | Buffer)[]): Promise<string[]> {
  const reply = await send('FT.SEARCH', 'products', query, 'NOCONTENT', ...options);
  return JSON.stringify(reply).match(/product:\d+/g) ?? [];
}

const vector = (...numbers: number[]): Buffer => Buffer.from(new Float32Array(numbers).buffer);

test('JSON changes one place in a document without reading it', { skip }, async () => {
  await loadProducts();
  await Promise.all([
    GlideJson.numincrby(client, 'product:1', '$.stock', -1),
    GlideJson.numincrby(client, 'product:1', '$.stock', -1),
    GlideJson.set(client, 'product:1', '$.price', '110'),
  ]);
  assert.deepEqual(
    JSON.parse(String(await GlideJson.get(client, 'product:1', { path: ['$.stock', '$.price'] }))),
    { '$.stock': [1], '$.price': [110] },
  );
});

test('a Bloom filter is much smaller than a set and makes few mistakes', { skip }, async () => {
  await send('BF.RESERVE', 'seen', '0.01', '20000');
  const items = Array.from({ length: 20_000 }, (_, i) => `user-${i}@example.com`);
  await send('BF.MADD', 'seen', ...items);
  await client.sadd('seen-set', items);
  const answers = (await send('BF.MEXISTS', 'seen', ...items)) as unknown[];
  assert.ok(answers.every(Boolean), 'no added item is missing');
  const others = (await send(
    'BF.MEXISTS',
    'seen',
    ...items.map((item) => `other-${item}`),
  )) as unknown[];
  const wrong = others.filter(Boolean).length / others.length;
  assert.ok(wrong < 0.015, `${wrong}`);
  const [filter, set] = [
    await send('MEMORY', 'USAGE', 'seen'),
    await send('MEMORY', 'USAGE', 'seen-set'),
  ];
  console.log(`filter ${filter} bytes, set ${set} bytes, wrong ${wrong * 100} %`);
  assert.ok(Number(set) > 20 * Number(filter));
});

test('a filter that must not grow refuses more items', { skip }, async () => {
  await send('BF.RESERVE', 'small', '0.01', '2', 'NONSCALING');
  await send('BF.MADD', 'small', 'a', 'b');
  await assert.rejects(send('BF.ADD', 'small', 'c'), /full/i);
});

test('the index follows the data', { skip }, async () => {
  await loadProducts();
  assert.deepEqual((await search('rain')).toSorted(), ['product:1', 'product:3']);
  await GlideJson.set(client, 'product:1', '$.name', '"Sun hat"');
  assert.deepEqual(await search('rain'), ['product:3']);
  await client.pexpire('product:3', 1);
  await sleep(200);
  assert.deepEqual(await search('rain'), []);
});

test('words, tags and numbers can be combined', { skip }, async () => {
  await loadProducts();
  assert.deepEqual(await search('@category:{shoes} @price:[0 70]'), ['product:3']);
  assert.deepEqual(await search('@category:{coats} -rain'), ['product:2']);
  assert.deepEqual(await search('@price:[80 +inf]', 'SORTBY', 'price', 'DESC'), [
    'product:2',
    'product:1',
    'product:4',
  ]);
  const facets = await send(
    ...'FT.AGGREGATE products * LOAD 1 @category GROUPBY 1 @category'.split(' '),
    ...'REDUCE COUNT 0 AS n'.split(' '),
  );
  assert.equal(JSON.stringify(facets).match(/"n"[^0-9]*2/g)?.length, 2);
});

test('an index that is created later reads the old data in the background', { skip }, async () => {
  for (let i = 0; i < 2000; i += 1) await client.hset(`h:${i}`, { word: i % 2 ? 'odd' : 'even' });
  await send(...'FT.CREATE late ON HASH PREFIX 1 h: SCHEMA word TAG'.split(' '));
  await untilIndexed('late');
  const [count] = (await send('FT.SEARCH', 'late', '@word:{odd}', 'LIMIT', '0', '0')) as number[];
  assert.equal(count, 1000);
});

test('a vector search finds neighbours, also inside a filter', { skip }, async () => {
  await loadProducts();
  const near = ['PARAMS', '2', 'q', vector(1, 0.1), 'DIALECT', '2'];
  assert.deepEqual(await search('*=>[KNN 2 @vector $q]', ...near), ['product:1', 'product:2']);
  assert.deepEqual(await search('@category:{shoes}=>[KNN 1 @vector $q]', ...near), ['product:3']);
});

test('FT.HYBRID puts first what words and vectors both find', { skip }, async () => {
  await loadProducts();
  const reply = await send(
    ...'FT.HYBRID products SEARCH rain VSIM @vector $q KNN 2 K 2 PARAMS 2 q'.split(' '),
    vector(0.3, 1),
  );
  const keys = JSON.stringify(reply).match(/product:\d+/g);
  assert.equal(keys?.[0], 'product:3', JSON.stringify(reply));
  assert.ok(keys?.includes('product:1') && keys.includes('product:4'));
});

test('a wider search in HNSW finds more of the true neighbours', { skip }, async () => {
  const dim = 32;
  // A fixed sequence, so that each run searches the same vectors.
  let state = 42;
  const random = () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state / 2 ** 32 - 0.5;
  };
  const make = () => vector(...Array.from({ length: dim }, random));
  const shape = `TYPE FLOAT32 DIM ${dim} DISTANCE_METRIC L2`;
  await send(...`FT.CREATE exact ON HASH PREFIX 1 v: SCHEMA v VECTOR FLAT 6 ${shape}`.split(' '));
  await send(
    ...`FT.CREATE graph ON HASH PREFIX 1 v: SCHEMA v VECTOR HNSW 10 ${shape} M 4 EF_CONSTRUCTION 20`.split(
      ' ',
    ),
  );
  for (let start = 0; start < 5000; start += 100) {
    await Promise.all(
      Array.from({ length: 100 }, (_, i) => client.hset(`v:${start + i}`, { v: make() })),
    );
  }
  const nearest = async (index: string, q: Buffer, width = '') => {
    const query = `*=>[KNN 10 @v $q${width}]`;
    const reply = await send('FT.SEARCH', index, query, 'NOCONTENT', 'PARAMS', '2', 'q', q);
    return new Set(JSON.stringify(reply).match(/v:\d+/g));
  };
  const recall = { narrow: 0, wide: 0 };
  for (let i = 0; i < 20; i += 1) {
    const q = make();
    const truth = await nearest('exact', q);
    recall.narrow += truth.intersection(await nearest('graph', q)).size / 200;
    recall.wide += truth.intersection(await nearest('graph', q, ' EF_RUNTIME 400')).size / 200;
  }
  console.log(JSON.stringify(recall));
  assert.ok(recall.wide > recall.narrow + 0.1 && recall.wide > 0.9, JSON.stringify(recall));
});
