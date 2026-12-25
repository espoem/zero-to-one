import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { BSON, type Collection, type Db, type MongoClient } from 'mongodb';
import { inContainer, openClient, removeDatabase, skip, uri } from './support.ts';

const { EJSON } = BSON;

let client: MongoClient;
let db: Db;
let orders: Collection<{ _id: number }>;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module13');
  await db.dropDatabase();
  orders = db.collection('orders');
  await orders.insertMany([{ _id: 1 }, { _id: 2 }]);
});
after(() => removeDatabase(client, 'module13'));

const run = (command: string): string => inContainer('zto-mongo', 'sh', '-ec', command);
const count = (): Promise<number> => orders.countDocuments();

test('a backup and the oplog bring the data back to just before a mistake', { skip }, async () => {
  const oplog = client.db('local').collection('oplog.rs');
  const last = await oplog.findOne({}, { sort: { ts: -1 } });
  run('rm -rf /tmp/m13 && mkdir -p /tmp/m13/log');
  run(`mongodump --quiet --uri '${uri}' --oplog --out /tmp/m13/base`);
  await orders.insertOne({ _id: 3 });
  await orders.deleteMany({});
  assert.equal(await count(), 0);

  // A command that deletes several documents can be one entry with a list.
  const deletion = { $or: [{ op: 'd', ns: 'module13.orders' }, { 'o.applyOps.op': 'd' }] };
  const mistake = await oplog.findOne(
    { ts: { $gt: last!['ts'] }, ...deletion },
    { sort: { ts: 1 } },
  );
  const { t, i } = mistake!['ts'];
  const query = EJSON.stringify({ ts: { $gt: last!['ts'] } });
  run(`mongodump --quiet --uri '${uri}' --db local --collection oplog.rs --query '${query}' --out /tmp/m13/oplog
       mv /tmp/m13/oplog/local/oplog.rs.bson /tmp/m13/log/oplog.bson
       mongorestore --quiet --uri '${uri}' --drop --nsInclude 'module13.*' /tmp/m13/base
       mongorestore --quiet --uri '${uri}' --oplogReplay --oplogLimit ${t}:${i} /tmp/m13/log`);
  assert.deepEqual(await orders.find().sort({ _id: 1 }).toArray(), [
    { _id: 1 },
    { _id: 2 },
    { _id: 3 },
  ]);
});

test('the data format can go back one version and not further', { skip }, async () => {
  const admin = client.db('admin');
  const format = async (): Promise<string> => {
    const command = { getParameter: 1, featureCompatibilityVersion: 1 };
    return (await admin.command(command))['featureCompatibilityVersion'].version;
  };
  assert.equal(await format(), '9.0');

  // A collection that uses something new of 9.0 blocks the way back.
  await db.createCollection('strict', { validator: { a: 1 }, validationLevel: 'constraint' });
  const goBack = (): Promise<unknown> =>
    admin.command({ setFeatureCompatibilityVersion: '8.3', confirm: true });
  await assert.rejects(goBack(), { codeName: 'CannotDowngrade' });
  await db.dropCollection('strict');
  await goBack();
  assert.equal(await format(), '8.3');
  await admin.command({ setFeatureCompatibilityVersion: '9.0', confirm: true });
  assert.equal(await format(), '9.0');
  await assert.rejects(admin.command({ setFeatureCompatibilityVersion: '7.0', confirm: true }));
});

test('a strict client may use only the commands of the stable API', { skip }, async () => {
  const strict = openClient({ serverApi: { version: '1', strict: true } });
  try {
    const collection = strict.db('module13').collection('orders');
    await collection.findOne();
    await assert.rejects(collection.distinct('_id'), { codeName: 'APIStrictError' });
  } finally {
    await strict.close();
  }
});

test('the server reports connections, cache and queues', { skip }, async () => {
  const status = await db.admin().serverStatus();
  assert.ok(status['connections'].available > 0);
  assert.ok(status['wiredTiger'].cache['maximum bytes configured'] > 0);
  assert.equal(typeof status['queues'].execution.read.normalPriority.queueLength, 'number');
});
