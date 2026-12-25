import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Db, Document, Filter, MongoClient } from 'mongodb';
import { missing, openClient, removeDatabase } from './support.ts';

const router = 'mongodb://127.0.0.1:27100/';
const skip = await missing(router, 'docker compose --profile sharding up -d --wait');

/** A document with a number as its `_id` and any other fields. */
interface Row extends Document {
  _id: number;
}

let client: MongoClient;
let admin: Db;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient({}, router);
  admin = client.db('admin');
  db = client.db('module09');
  await db.dropDatabase();
  await admin.command({ enableSharding: 'module09', primaryShard: 'config' });
});
after(() => removeDatabase(client, 'module09'));

/** Shards a new collection and fills it. */
async function sharded(name: string, key: Document, documents: Document[]): Promise<void> {
  await admin.command({ shardCollection: `module09.${name}`, key });
  await db.collection(name).insertMany(documents);
}

/** The shards that a query must ask. */
async function asked(name: string, filter: Filter<Document>): Promise<string[]> {
  const plan = await db.collection(name).find(filter).explain('queryPlanner');
  const shards: { shardName: string }[] = plan['queryPlanner'].winningPlan.shards;
  return shards.map(({ shardName }) => shardName).toSorted();
}

/** The number of own documents and of orphans on each shard. */
async function distribution(name: string): Promise<Record<string, [number, number]>> {
  const [row] = await admin
    .aggregate([{ $shardedDataDistribution: {} }, { $match: { ns: `module09.${name}` } }])
    .toArray();
  const shards: Document[] = row!['shards'];
  return Object.fromEntries(
    shards.map((shard) => [
      shard['shardName'],
      [shard['numOwnedDocuments'], shard['numOrphanedDocs']],
    ]),
  );
}

const orders = Array.from({ length: 100 }, (_, n) => ({ _id: n, customer: n % 20, n }));

test('a query with the shard key asks one shard, another query asks all', { skip }, async () => {
  await sharded('orders', { customer: 1, _id: 1 }, orders);
  await admin.command({ split: 'module09.orders', middle: { customer: 10, _id: 0 } });
  await admin.command({
    moveRange: 'module09.orders',
    min: { customer: 10, _id: 0 },
    toShard: 'shard1',
  });
  assert.deepEqual(await asked('orders', { customer: 3 }), ['config']);
  assert.deepEqual(await asked('orders', { customer: 15 }), ['shard1']);
  assert.deepEqual(await asked('orders', { n: 3 }), ['config', 'shard1']);
});

test('the old shard keeps moved documents, but nobody sees them twice', { skip }, async () => {
  assert.deepEqual(await distribution('orders'), { config: [50, 50], shard1: [50, 0] });
  assert.equal(await db.collection('orders').countDocuments(), 100);
  assert.equal(await db.collection('orders').estimatedDocumentCount(), 150);
});

test('a growing key fills one shard, a hashed key fills all', { skip }, async () => {
  const documents = Array.from({ length: 200 }, (_, at) => ({ at }));
  await sharded('growing', { at: 1 }, documents);
  await sharded('hashed', { at: 'hashed' }, documents);
  assert.equal(Object.keys(await distribution('growing')).length, 1);
  const hashed = Object.values(await distribution('hashed')).map(([own]) => own);
  assert.equal(hashed.length, 2);
  for (const own of hashed) assert.ok(own > 60);
  assert.equal((await asked('hashed', { at: 5 })).length, 1);
  assert.equal((await asked('hashed', { at: { $gt: 5, $lt: 8 } })).length, 2);
});

test('a unique index must begin with the shard key', { skip }, async () => {
  await assert.rejects(db.collection('orders').createIndex({ n: 1 }, { unique: true }), {
    codeName: 'CannotCreateIndex',
  });
  await db.collection('orders').createIndex({ customer: 1, _id: 1, n: 1 }, { unique: true });
});

test('a new shard key value moves the document to another shard', { skip }, async () => {
  const collection = db.collection<Row>('orders');
  const filter = { customer: 3, _id: 3 };
  await collection.updateOne(filter, { $set: { customer: 18 } });
  assert.equal(await collection.countDocuments({ customer: 18, _id: 3 }), 1);
  assert.equal(await collection.countDocuments(filter), 0);
});

test('a transaction can change documents on two shards', { skip }, async () => {
  const collection = db.collection('orders');
  await client.withSession((session) =>
    session.withTransaction(async () => {
      await collection.updateOne({ customer: 1 }, { $set: { paid: true } }, { session });
      await collection.updateOne({ customer: 12 }, { $set: { paid: true } }, { session });
    }),
  );
  assert.equal(await collection.countDocuments({ paid: true }), 2);
});

test('a refined key has one more field, and no data moves', { skip }, async () => {
  await sharded('refined', { customer: 1 }, orders);
  const collection = db.collection('refined');
  await collection.createIndex({ customer: 1, _id: 1 });
  await admin.command({
    refineCollectionShardKey: 'module09.refined',
    key: { customer: 1, _id: 1 },
  });
  const entry = await client
    .db('config')
    .collection<Document & { _id: string }>('collections')
    .findOne({
      _id: 'module09.refined',
    });
  assert.deepEqual(entry?.['key'], { customer: 1, _id: 1 });
});

test('resharding changes the key and distributes the data', { skip }, async () => {
  await sharded('moved', { n: 1 }, orders);
  await admin.command({
    reshardCollection: 'module09.moved',
    key: { customer: 'hashed' },
    numInitialChunks: 4,
  });
  assert.equal((await asked('moved', { customer: 5 })).length, 1);
  const own = Object.values(await distribution('moved')).map(([count]) => count);
  assert.equal(own.length, 2);
  assert.equal(own[0]! + own[1]!, 100);
});

test('a collection without a shard key can move to another shard', { skip }, async () => {
  await db.collection<Row>('small').insertMany([{ _id: 1 }, { _id: 2 }]);
  await admin.command({ moveCollection: 'module09.small', toShard: 'shard1' });
  const [stats] = await db
    .collection('small')
    .aggregate([{ $collStats: { count: {} } }])
    .toArray();
  assert.equal(stats?.['shard'], 'shard1');
});

test('the server can judge a key before you choose it', { skip }, async () => {
  const result = await admin.command({
    analyzeShardKey: 'module09.orders',
    key: { customer: 1 },
    readWriteDistribution: false,
    sampleRate: 1,
  });
  const { numDistinctValues, isUnique } = result['keyCharacteristics'];
  assert.equal(isUnique, false);
  assert.equal(Number(numDistinctValues), 20);
});
