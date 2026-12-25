import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  type Db,
  Decimal128,
  Double,
  Int32,
  Long,
  type MongoClient,
  MongoServerError,
  ObjectId,
} from 'mongodb';
import { inContainer, openClient, removeDatabase, skip } from './support.ts';

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module01');
  await db.dropDatabase();
});
after(() => removeDatabase(client, 'module01'));

test('the server has version 9.0', { skip }, async () => {
  const { version } = await db.admin().serverInfo();
  assert.match(version, /^9\.0\./);
});

test('a collection appears with its first document', { skip }, async () => {
  assert.deepEqual(await db.listCollections().toArray(), []);
  const { insertedId } = await db
    .collection('customers')
    .insertOne({ name: 'Ada', emails: ['ada@example.com'] });
  assert.ok(insertedId instanceof ObjectId);
  const names = (await db.listCollections().toArray()).map((c) => c.name);
  assert.deepEqual(names, ['customers']);
});

test('the shell and the driver see the same document', { skip }, () => {
  const out = inContainer(
    'zto-mongo',
    'mongosh',
    '--quiet',
    'module01',
    '--eval',
    'EJSON.stringify(db.customers.findOne({ emails: "ada@example.com" }, { _id: 0 }))',
  );
  assert.deepEqual(JSON.parse(out), { name: 'Ada', emails: ['ada@example.com'] });
});

test('two documents cannot have the same _id', { skip }, async () => {
  const ids = db.collection<{ _id: string }>('ids');
  await ids.insertOne({ _id: 'a' });
  await assert.rejects(
    ids.insertOne({ _id: 'a' }),
    (e) => e instanceof MongoServerError && e.code === 11000,
  );
});

test('each number type keeps its type and they compare by value', { skip }, async () => {
  const numbers = db.collection<{ _id: string; n: unknown }>('numbers');
  await numbers.insertMany([
    { _id: 'int', n: new Int32(2) },
    { _id: 'long', n: Long.fromNumber(2) },
    { _id: 'double', n: new Double(2) },
    { _id: 'decimal', n: Decimal128.fromString('2.00') },
    { _id: 'text', n: '2' },
  ]);
  assert.equal(await numbers.countDocuments({ n: 2 }), 4);
  const types = await numbers
    .aggregate([{ $sort: { _id: 1 } }, { $project: { type: { $type: '$n' } } }])
    .toArray();
  assert.deepEqual(
    types.map((d) => d['type']),
    ['decimal', 'double', 'int', 'long', 'string'],
  );
});

test('0.1 + 0.2 is exact only with Decimal128', { skip }, async () => {
  const sums = db.collection<{ _id: string; total: Double | Decimal128 | number }>('sums');
  await sums.insertMany([
    { _id: 'double', total: new Double(0) },
    { _id: 'decimal', total: Decimal128.fromString('0') },
  ]);
  for (const step of ['0.1', '0.2']) {
    await sums.updateOne({ _id: 'double' }, { $inc: { total: Number(step) } });
    await sums.updateOne({ _id: 'decimal' }, { $inc: { total: Decimal128.fromString(step) } });
  }
  assert.equal((await sums.findOne({ _id: 'double' }))?.total, 0.30000000000000004);
  assert.equal(String((await sums.findOne({ _id: 'decimal' }))?.total), '0.3');
});

test('sorting follows the order of the types', { skip }, async () => {
  const mixed = db.collection<{ _id: number; v?: unknown }>('mixed');
  await mixed.insertMany([
    { _id: 1, v: new Date(0) },
    { _id: 2, v: true },
    { _id: 3, v: [] },
    { _id: 4, v: { a: 1 } },
    { _id: 5, v: 'text' },
    { _id: 6, v: 7 },
    { _id: 7, v: null },
    { _id: 8 },
    { _id: 9, v: new ObjectId() },
    { _id: 10, v: [100, 3] },
  ]);
  const ids = (await mixed.find().sort({ v: 1, _id: 1 }).toArray()).map((d) => d._id);
  // The empty array comes first, and [100, 3] is sorted by its smallest element.
  assert.deepEqual(ids, [3, 7, 8, 10, 6, 5, 4, 9, 2, 1]);
  const below = (
    await mixed
      .find({ v: { $lt: 10 } })
      .sort({ _id: 1 })
      .toArray()
  ).map((d) => d._id);
  assert.deepEqual(below, [6, 10]);
});

test('null in a query also finds documents without the field', { skip }, async () => {
  const mixed = db.collection('mixed');
  assert.equal(await mixed.countDocuments({ v: null }), 2);
  assert.equal(await mixed.countDocuments({ v: { $type: 'null' } }), 1);
  assert.equal(await mixed.countDocuments({ v: { $exists: false } }), 1);
});

test(
  'comparing a whole embedded document depends on the order of its fields',
  { skip },
  async () => {
    const people = db.collection('people');
    await people.insertOne({ address: { city: 'Brno', zip: '60200' } });
    assert.equal(await people.countDocuments({ address: { city: 'Brno', zip: '60200' } }), 1);
    assert.equal(await people.countDocuments({ address: { zip: '60200', city: 'Brno' } }), 0);
    assert.equal(
      await people.countDocuments({ 'address.zip': '60200', 'address.city': 'Brno' }),
      1,
    );
  },
);

test('a document above 16 MiB is refused', { skip }, async () => {
  const big = db.collection('big');
  await big.insertOne({ data: 'x'.repeat(16 * 1024 * 1024 - 100) });
  await assert.rejects(
    big.insertOne({ data: 'x'.repeat(16 * 1024 * 1024) }),
    /BSON|object to insert too large|size/,
  );
});

test('a large collection of similar documents is compressed on disk', { skip }, async () => {
  const visits = db.collection('visits');
  await visits.insertMany(
    Array.from({ length: 20_000 }, (_, i) => ({
      page: '/products/shoes',
      status: 200,
      visitor: i,
      country: 'CZ',
    })),
  );
  await db.admin().command({ fsync: 1 });
  const [stats] = await visits.aggregate([{ $collStats: { storageStats: {} } }]).toArray();
  const { size, storageSize } = stats!['storageStats'];
  assert.ok(storageSize < size / 2);
});
