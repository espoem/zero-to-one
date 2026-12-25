import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Db, type MongoClient, MongoServerError } from 'mongodb';
import type { Document } from '../lib/01-bson-format.ts';
import { check, type Schema } from '../lib/03-schema-check.ts';
import { openClient, removeDatabase, skip } from './support.ts';

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module03');
  await db.dropDatabase();
});
after(() => removeDatabase(client, 'module03'));

const refused = (e: unknown): boolean => e instanceof MongoServerError && e.code === 121;

const schema: Schema = {
  bsonType: 'object',
  required: ['name', 'price'],
  properties: { name: { bsonType: 'string' }, price: { bsonType: 'number', minimum: 0 } },
};

test('the server and our checker agree about the same documents', { skip }, async () => {
  const products = await db.createCollection('products', { validator: { $jsonSchema: schema } });
  const samples: Document[] = [
    { name: 'Shoe', price: 5 },
    { name: 'Shoe' },
    { name: 1, price: 5 },
    { name: 'Shoe', price: -1 },
    { name: 'Shoe', price: 1, prise: 2 },
  ];
  for (const sample of samples) {
    const accepted = await products.insertOne({ ...sample }).then(
      () => true,
      (e) => !refused(e),
    );
    assert.equal(accepted, check(sample, schema).length === 0, JSON.stringify(sample));
  }
});

test('the error names the rule that a document breaks', { skip }, async () => {
  await assert.rejects(db.collection('products').insertOne({ name: 'Shoe', price: '5' }), (e) => {
    assert.ok(e instanceof MongoServerError);
    const [rule] = e.errInfo!['details'].schemaRulesNotSatisfied;
    assert.equal(rule.operatorName, 'properties');
    assert.equal(rule.propertiesNotSatisfied[0].propertyName, 'price');
    return true;
  });
});

test(
  'old invalid documents stay, and the levels treat their updates differently',
  { skip },
  async () => {
    const old = db.collection<{ _id: number; name?: string; price?: number; seen?: number }>('old');
    await old.insertOne({ _id: 1, name: 'Shoe' });
    const level = (validationLevel: string) =>
      db.command({ collMod: 'old', validator: { $jsonSchema: schema }, validationLevel });
    await level('moderate');
    await old.updateOne({ _id: 1 }, { $set: { seen: 1 } });
    await level('strict');
    await assert.rejects(old.updateOne({ _id: 1 }, { $set: { seen: 2 } }), refused);
    // A query with the negated rule finds the documents that still need work.
    assert.equal(await old.countDocuments({ $nor: [{ $jsonSchema: schema }] }), 1);
  },
);

test('the level constraint guarantees that every document is valid', { skip }, async () => {
  const old = db.collection<{ _id: number; price?: number }>('old');
  const upgrade = async () => {
    await db.command({ collMod: 'old', prepareConstraintValidationLevel: true });
    await db.command({ collMod: 'old', validationLevel: 'constraint' });
  };
  await assert.rejects(upgrade());
  await old.updateOne({ _id: 1 }, { $set: { price: 5 } });
  await upgrade();
  await assert.rejects(old.insertOne({ _id: 2 }, { bypassDocumentValidation: true }));
});

test('a bucket never grows above its limit, even with parallel writers', { skip }, async () => {
  const reviews = db.collection<{ product: string; count: number; items: number[] }>('reviews');
  await reviews.createIndex({ product: 1, count: 1 });
  const add = (n: number) =>
    reviews.updateOne(
      { product: 'shoe', count: { $lt: 10 } },
      { $push: { items: n }, $inc: { count: 1 } },
      { upsert: true },
    );
  await add(0);
  await Promise.all(Array.from({ length: 99 }, (_, i) => add(i + 1)));
  const buckets = await reviews.find({ product: 'shoe' }).toArray();
  assert.ok(buckets.every((b) => b.count === b.items.length && b.count <= 10));
  assert.deepEqual(
    buckets.flatMap((b) => b.items).toSorted((a, b) => a - b),
    Array.from({ length: 100 }, (_, i) => i),
  );
});

test('one $lookup joins the documents that a reference names', { skip }, async () => {
  await db
    .collection<{ _id: string; name: string }>('makers')
    .insertOne({ _id: 'm1', name: 'Botas' });
  await db
    .collection<{ _id: string; maker: string }>('shoes')
    .insertOne({ _id: 's1', maker: 'm1' });
  const [shoe] = await db
    .collection('shoes')
    .aggregate([
      { $lookup: { from: 'makers', localField: 'maker', foreignField: '_id', as: 'maker' } },
      { $unwind: '$maker' },
    ])
    .toArray();
  assert.deepEqual(shoe, { _id: 's1', maker: { _id: 'm1', name: 'Botas' } });
  // The database does not check references: this document points to nothing.
  await db
    .collection<{ _id: string; maker: string }>('shoes')
    .insertOne({ _id: 's2', maker: 'gone' });
});

test('a view hides fields and cannot be written', { skip }, async () => {
  await db.collection('employees').insertOne({ name: 'Ada', salary: 100 });
  await db.createCollection('staff', {
    viewOn: 'employees',
    pipeline: [{ $project: { _id: 0, salary: 0 } }],
  });
  assert.deepEqual(await db.collection('staff').find().toArray(), [{ name: 'Ada' }]);
  await assert.rejects(db.collection('staff').insertOne({ name: 'Bob' }), /view/);
});

test('a capped collection keeps only its newest documents', { skip }, async () => {
  const log = await db.createCollection('log', { capped: true, size: 100_000, max: 3 });
  for (const n of [1, 2, 3, 4, 5]) await log.insertOne({ n });
  assert.deepEqual(
    (await log.find({}, { projection: { _id: 0 } }).toArray()).map((d) => d['n']),
    [3, 4, 5],
  );
});

test('a clustered collection needs no separate index for _id', { skip }, async () => {
  const clustered = await db.createCollection('clustered', {
    clusteredIndex: { key: { _id: 1 }, unique: true },
  });
  await clustered.insertMany(Array.from({ length: 100 }, (_, _id) => ({ _id })) as never);
  const plan = await clustered
    .find({ _id: { $gte: 50, $lt: 60 } } as never)
    .explain('executionStats');
  assert.equal(plan['executionStats'].totalKeysExamined, 0);
  assert.ok(plan['executionStats'].totalDocsExamined <= 11);
  const [stats] = await clustered.aggregate([{ $collStats: { storageStats: {} } }]).toArray();
  assert.equal(stats!['storageStats'].totalIndexSize, 0);
});

test('a TTL index removes documents some time after their end', { skip }, async () => {
  const sessions = db.collection('sessions');
  await db.admin().command({ setParameter: 1, ttlMonitorSleepSecs: 1 });
  await sessions.createIndex({ until: 1 }, { expireAfterSeconds: 0 });
  await sessions.insertMany([
    { user: 'a', until: new Date() },
    { user: 'b', until: new Date(Date.now() + 3_600_000) },
    { user: 'c', until: 'never' },
  ]);
  for (let i = 0; i < 50 && (await sessions.countDocuments()) === 3; i++) await sleep(200);
  assert.deepEqual(
    (await sessions.find().sort({ user: 1 }).toArray()).map((s) => s['user']),
    ['b', 'c'],
  );
});
