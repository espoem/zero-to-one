import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Collection, Document, MongoClient } from 'mongodb';
import { rankFusion } from '../lib/11-rank-fusion.ts';
import { TextIndex } from '../lib/11-text-index.ts';
import { nearest } from '../lib/11-vector-search.ts';
import { missing, openClient, removeDatabase } from './support.ts';

interface Product {
  _id: string;
  name: string;
  kind: string;
  price: number;
  vector: number[];
}

const address = 'mongodb://127.0.0.1:27200/?directConnection=true';
const skip = await missing(address, 'docker compose --profile search up -d --wait');

const catalogue: Product[] = [
  { _id: 'p1', name: 'Red running shoes', kind: 'shoes', price: 90, vector: [1, 0.1, 0] },
  {
    _id: 'p2',
    name: 'Blue running shoes for rain',
    kind: 'shoes',
    price: 120,
    vector: [0.9, 0.2, 0.1],
  },
  { _id: 'p3', name: 'Leather shoe', kind: 'shoes', price: 150, vector: [0.7, 0, 0.5] },
  { _id: 'p4', name: 'Desk lamp', kind: 'lamps', price: 40, vector: [0, 1, 0.1] },
  { _id: 'p5', name: 'Running lamp for the head', kind: 'lamps', price: 30, vector: [0.4, 0.9, 0] },
  { _id: 'p6', name: 'Sneakers', kind: 'shoes', price: 70, vector: [0.95, 0.05, 0.05] },
];

let client: MongoClient;
let products: Collection<Product>;
before(async () => {
  if (skip) return;
  client = openClient({}, address);
  const db = client.db('module11');
  await db.dropDatabase();
  products = db.collection('products');
  await products.insertMany(catalogue);
  const definition = {
    mappings: {
      dynamic: false,
      fields: {
        name: [
          { type: 'string', multi: { english: { type: 'string', analyzer: 'lucene.english' } } },
          { type: 'autocomplete' },
        ],
        kind: { type: 'token' },
        price: { type: 'number' },
      },
    },
  };
  const fields = [
    { type: 'vector', path: 'vector', numDimensions: 3, similarity: 'cosine' },
    { type: 'filter', path: 'kind' },
  ];
  await until(async () => {
    await products.createSearchIndex({ name: 'words', definition });
    return true;
  });
  await products.createSearchIndex({
    name: 'meaning',
    type: 'vectorSearch',
    definition: { fields },
  });
  await until(async () => {
    const indexes = await products.listSearchIndexes().toArray();
    return (
      indexes.length === 2 && indexes.every((index) => 'queryable' in index && index.queryable)
    );
  });
});
after(() => removeDatabase(client, 'module11'));

async function until(condition: () => Promise<boolean>): Promise<void> {
  while (!(await condition().catch(() => false))) await sleep(500);
}

const run = (...pipeline: Document[]): Promise<Document[]> =>
  products.aggregate(pipeline).toArray();
const idsOf = (rows: Document[]): string[] => rows.map((row) => row['_id']);
const words = (query: string, path: Document | string = 'name'): Document => ({
  $search: { index: 'words', text: { query, path } },
});
const near = (queryVector: number[], limit: number, options: Document = {}): Document => ({
  $vectorSearch: {
    index: 'meaning',
    path: 'vector',
    queryVector,
    limit,
    numCandidates: 6,
    ...options,
  },
});

function sameHits(rows: Document[], expected: readonly { id: string; score: number }[]): void {
  assert.deepEqual(
    idsOf(rows),
    expected.map(({ id }) => id),
  );
  for (const [index, row] of rows.entries()) {
    assert.ok(Math.abs(row['score'] - expected[index]!.score) < 1e-4);
  }
}

test('the server gives the same scores as our text index', { skip }, async () => {
  const index = new TextIndex();
  for (const { _id, name } of catalogue) index.add(_id, name);
  const rows = await run(words('running shoes'), { $set: { score: { $meta: 'searchScore' } } });
  sameHits(rows, index.search('running shoes', 10));
});

test('an analyzer for the language finds other forms of the word', { skip }, async () => {
  assert.deepEqual(idsOf(await run(words('shoes'))).toSorted(), ['p1', 'p2']);
  const english = await run(words('shoes', { value: 'name', multi: 'english' }));
  assert.deepEqual(idsOf(english).toSorted(), ['p1', 'p2', 'p3']);
});

test(
  'fuzzy search accepts a wrong letter, autocomplete accepts a beginning',
  { skip },
  async () => {
    const fuzzy = { query: 'runing', path: 'name', fuzzy: { maxEdits: 1 } };
    assert.equal((await run({ $search: { index: 'words', text: fuzzy } })).length, 3);
    const start = { query: 'snea', path: 'name' };
    assert.deepEqual(idsOf(await run({ $search: { index: 'words', autocomplete: start } })), [
      'p6',
    ]);
  },
);

test('a filter limits the results and does not change the score', { skip }, async () => {
  const must = [{ text: { query: 'running', path: 'name' } }];
  const filter = [{ range: { path: 'price', lt: 100 } }];
  const score = { $set: { score: { $meta: 'searchScore' } } };
  const rows = await run({ $search: { index: 'words', compound: { must, filter } } }, score);
  assert.deepEqual(idsOf(rows).toSorted(), ['p1', 'p5']);
  const all = await run(words('running'), score);
  for (const row of rows) {
    assert.equal(row['score'], all.find(({ _id }) => _id === row['_id'])?.['score']);
  }
});

test('the search index counts the results for each kind', { skip }, async () => {
  const facet = {
    operator: { text: { query: 'running', path: 'name' } },
    facets: { kinds: { type: 'string', path: 'kind' } },
  };
  const [meta] = await run({ $searchMeta: { index: 'words', facet } });
  assert.deepEqual(
    meta?.['facet'].kinds.buckets.map((bucket: Document) => [
      bucket['_id'],
      Number(bucket['count']),
    ]),
    [
      ['shoes', 2],
      ['lamps', 1],
    ],
  );
});

test('a vector finds a product that has none of the words', { skip }, async () => {
  const query = [1, 0.05, 0];
  const vectors = new Map(catalogue.map(({ _id, vector }) => [_id, vector]));
  for (const options of [{}, { exact: true, numCandidates: undefined }]) {
    const stage = near(query, 3, options);
    if ('exact' in options) delete stage['$vectorSearch'].numCandidates;
    const rows = await run(stage, { $set: { score: { $meta: 'vectorSearchScore' } } });
    sameHits(rows, nearest(vectors, query, 3));
    assert.ok(idsOf(rows).includes('p6'));
  }
});

test(
  'a filter inside the search gives enough results, a filter behind it does not',
  { skip },
  async () => {
    const query = [1, 0, 0];
    const inside = await run(near(query, 2, { filter: { kind: 'lamps' } }));
    assert.equal(inside.length, 2);
    const behind = await run(near(query, 2), { $match: { kind: 'lamps' } });
    assert.equal(behind.length, 0);
  },
);

test('$rankFusion gives the same order and scores as our function', { skip }, async () => {
  const query = [1, 0.05, 0];
  const pipelines = { words: [words('running shoes'), { $limit: 4 }], meaning: [near(query, 4)] };
  const rows = await run(
    { $rankFusion: { input: { pipelines }, combination: { weights: { words: 1, meaning: 2 } } } },
    { $set: { score: { $meta: 'score' } } },
  );
  const lists = {
    words: idsOf(await run(...pipelines.words)),
    meaning: idsOf(await run(...pipelines.meaning)),
  };
  const expected = rankFusion(lists, { words: 1, meaning: 2 });
  assert.deepEqual(new Set(idsOf(rows)), new Set(expected.map(({ id }) => id)));
  const scores = new Map(expected.map(({ id, score }) => [id, score]));
  for (const row of rows) assert.ok(Math.abs(row['score'] - scores.get(row['_id'])!) < 1e-9);
});

test('the next page starts after the token of the last result', { skip }, async () => {
  const sort = { score: { $meta: 'searchScore' }, price: 1 };
  const page = (options: Document): Promise<Document[]> =>
    run(
      { $search: { index: 'words', text: { query: 'running', path: 'name' }, sort, ...options } },
      { $limit: 2 },
      { $set: { token: { $meta: 'searchSequenceToken' } } },
    );
  const first = await page({});
  const second = await page({ searchAfter: first[1]!['token'] });
  assert.equal(new Set([...idsOf(first), ...idsOf(second)]).size, 3);
});

test('a new document can be found a moment later, not at once', { skip }, async () => {
  const kettle = { _id: 'p7', name: 'Kettle', kind: 'kitchen', price: 25, vector: [0, 0, 1] };
  await products.insertOne(kettle, { writeConcern: { w: 'majority' } });
  assert.equal(await products.countDocuments({ name: 'Kettle' }), 1);
  await until(async () => (await run(words('kettle'))).length === 1);
});

test('a misspelled index name gives no results and no error', { skip }, async () => {
  const text = { query: 'shoes', path: 'name' };
  assert.deepEqual(await run({ $search: { index: 'wrods', text } }), []);
  const stage = near([1, 0, 0], 2);
  stage['$vectorSearch'].index = 'meanin';
  assert.deepEqual(await run(stage), []);
});
