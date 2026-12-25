import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Collection, Db, Document, Filter, MongoClient, Sort } from 'mongodb';
import { CompoundIndex } from '../lib/04-compound-index.ts';
import { openClient, removeDatabase, skip } from './support.ts';

let client: MongoClient;
let db: Db;
let orders: Collection;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module04');
  await db.dropDatabase();
  orders = db.collection('orders');
  await orders.insertMany(
    Array.from({ length: 10_000 }, (_, n) => ({
      customer: n % 100,
      day: Math.floor(n / 100),
      total: (n * 7919) % 1000,
      state: n % 50 === 0 ? 'open' : 'done',
    })),
  );
});
after(() => removeDatabase(client, 'module04'));

interface Stats {
  keys: number;
  docs: number;
  found: number;
  sorts: boolean;
}

/** Runs a query with one index and returns the work of the server. */
async function measure(
  hint: Document | string,
  filter: Filter<Document>,
  sort: Sort = {},
  projection?: Document,
): Promise<Stats> {
  const options = projection === undefined ? {} : { projection };
  const plan = await orders.find(filter, options).sort(sort).hint(hint).explain('executionStats');
  const {
    totalKeysExamined: keys,
    totalDocsExamined: docs,
    nReturned: found,
  } = plan['executionStats'];
  return {
    keys,
    docs,
    found,
    sorts: JSON.stringify(plan['queryPlanner'].winningPlan).includes('"SORT"'),
  };
}

test('without an index the server reads every document', { skip }, async () => {
  const stats = await measure({ $natural: 1 }, { customer: 7, day: 5 });
  assert.deepEqual(stats, { keys: 0, docs: 10_000, found: 1, sorts: false });
});

test(
  'equality, sort, range: the order of the fields decides about the work',
  { skip },
  async () => {
    const filter = { customer: 7, total: { $gte: 500 } };
    const sort = { day: 1 } as const;
    await orders.createIndexes([
      { key: { customer: 1, day: 1, total: 1 }, name: 'esr' },
      { key: { customer: 1, total: 1, day: 1 }, name: 'ers' },
      { key: { total: 1, day: 1, customer: 1 }, name: 'range-first' },
    ]);
    const esr = await measure('esr', filter, sort);
    const ers = await measure('ers', filter, sort);
    const rangeFirst = await measure('range-first', filter, sort);
    assert.ok(!esr.sorts && ers.sorts && rangeFirst.sorts);
    assert.equal(esr.found, ers.found);
    assert.ok(ers.keys <= esr.found + 1);
    assert.ok(esr.keys <= 200);
    assert.ok(rangeFirst.keys > 1000, `${rangeFirst.keys}`);
  },
);

test('our index examines as many keys as the server', { skip }, async () => {
  const documents = await orders
    .find({}, { projection: { _id: 0, customer: 1, day: 1 } })
    .limit(2000)
    .toArray();
  const small = db.collection<{ _id: number; day: number; customer: number }>('small');
  await small.insertMany(
    documents.map((d, _id) => ({ _id, day: d['day'], customer: d['customer'] })),
  );
  await small.createIndex({ day: 1, customer: 1 });
  const ours = new CompoundIndex([
    { path: 'day', direction: 1 },
    { path: 'customer', direction: 1 },
  ]);
  documents.forEach((d, id) => ours.put(id, { customer: d['customer'], day: d['day'] }));
  const plan = await small
    .find({ day: { $gte: 5, $lte: 9 }, customer: 7 })
    .explain('executionStats');
  const { ids, examined } = ours.scan([
    { low: 5, high: 9 },
    { low: 7, high: 7 },
  ]);
  assert.equal(plan['executionStats'].nReturned, ids.length);
  assert.equal(plan['executionStats'].totalKeysExamined, examined);
});

test('a covered query reads no document', { skip }, async () => {
  const stats = await measure('esr', { customer: 7 }, {}, { _id: 0, day: 1, total: 1 });
  assert.equal(stats.docs, 0);
  assert.equal((await measure('esr', { customer: 7 }, {}, { day: 1 })).docs, 100);
});

test(
  'a compound index serves a filter on its first field, but not on its second',
  { skip },
  async () => {
    assert.ok((await measure('esr', { customer: 7 })).keys <= 101);
    assert.ok((await measure('esr', { day: 5 })).keys > 100);
  },
);

test('a partial index contains only the open orders', { skip }, async () => {
  await orders.createIndex(
    { day: 1 },
    { name: 'open', partialFilterExpression: { state: 'open' } },
  );
  const plan = (filter: Filter<Document>) => orders.find(filter).explain('queryPlanner');
  assert.match(
    JSON.stringify((await plan({ day: 5, state: 'open' }))['queryPlanner'].winningPlan),
    /"open"/,
  );
  assert.doesNotMatch(
    JSON.stringify((await plan({ day: 5 }))['queryPlanner'].winningPlan),
    /"open"/,
  );
  const [stats] = await orders.aggregate([{ $collStats: { storageStats: {} } }]).toArray();
  const sizes = stats!['storageStats'].indexSizes;
  assert.ok(sizes.open < sizes.esr / 2);
});

test('a unique partial index allows many documents without the field', { skip }, async () => {
  const users = db.collection('users');
  await users.createIndex({ email: 1 }, { unique: true });
  await users.insertOne({ name: 'Ada' });
  await assert.rejects(users.insertOne({ name: 'Bob' }), /E11000/);
  await users.dropIndex('email_1');
  await users.createIndex(
    { email: 1 },
    { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
  );
  await users.insertMany([{ name: 'Bob' }, { name: 'Cyril' }, { email: 'a@example.com' }]);
  await assert.rejects(users.insertOne({ email: 'a@example.com' }), /E11000/);
});

test('an index on an array joins two limits only with $elemMatch', { skip }, async () => {
  const students = db.collection('students');
  await students.insertMany([{ grades: [70, 95] }, { grades: [50, 99] }, { grades: [80, 85] }]);
  await students.createIndex({ grades: 1 });
  const bounds = async (filter: Document): Promise<string[]> => {
    const plan = await students.find(filter).explain('queryPlanner');
    return plan['queryPlanner'].winningPlan.inputStage.indexBounds.grades;
  };
  assert.equal(await students.countDocuments({ grades: { $gte: 80, $lte: 85 } }), 3);
  assert.equal(
    await students.countDocuments({ grades: { $elemMatch: { $gte: 80, $lte: 85 } } }),
    1,
  );
  assert.deepEqual(await bounds({ grades: { $elemMatch: { $gte: 80, $lte: 85 } } }), ['[80, 85]']);
  assert.notDeepEqual(await bounds({ grades: { $gte: 80, $lte: 85 } }), ['[80, 85]']);
});

test('two arrays cannot share a compound index', { skip }, async () => {
  const c = db.collection('parallel');
  await c.createIndex({ a: 1, b: 1 });
  await c.insertOne({ a: [1, 2], b: 3 });
  await assert.rejects(c.insertOne({ a: [1, 2], b: [3, 4] }), /parallel arrays/);
});

test('a hidden index is still maintained, but no plan uses it', { skip }, async () => {
  await db.command({ collMod: 'orders', index: { name: 'esr', hidden: true } });
  const plan = await orders.find({ customer: 7, day: 5 }).explain('queryPlanner');
  assert.doesNotMatch(JSON.stringify(plan['queryPlanner'].winningPlan), /"esr"/);
  await db.command({ collMod: 'orders', index: { name: 'esr', hidden: false } });
});

test(
  'an index with a collation ignores case only for queries with the same collation',
  { skip },
  async () => {
    const names = db.collection('names');
    await names.insertMany([{ n: 'Ada' }, { n: 'ADA' }, { n: 'Bob' }]);
    const collation = { locale: 'en', strength: 2 };
    await names.createIndex({ n: 1 }, { collation });
    assert.equal((await names.find({ n: 'ada' }).collation(collation).toArray()).length, 2);
    assert.equal((await names.find({ n: 'ada' }).toArray()).length, 0);
    const plan = await names.find({ n: 'ada' }).explain('queryPlanner');
    assert.equal(plan['queryPlanner'].winningPlan.stage, 'COLLSCAN');
  },
);

test('$indexStats counts the uses of each index, without explain', { skip }, async () => {
  await orders.find({ customer: 7 }).hint('esr').toArray();
  const stats = await orders.aggregate([{ $indexStats: {} }]).toArray();
  const uses = (name: string) => Number(stats.find((s) => s['name'] === name)!['accesses'].ops);
  assert.equal(uses('esr'), 1);
  assert.equal(uses('range-first'), 0);
});
