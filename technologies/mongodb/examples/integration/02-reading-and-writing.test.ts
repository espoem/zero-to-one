import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  type CommandStartedEvent,
  type Db,
  type MongoClient,
  MongoBulkWriteError,
  MongoNetworkTimeoutError,
  MongoServerError,
} from 'mongodb';
import { openClient, removeDatabase, skip } from './support.ts';

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module02');
  await db.dropDatabase();
});
after(() => removeDatabase(client, 'module02'));

/** Runs `work` with a client of its own and returns the names of the commands that it sent. */
async function commandsOf(work: (db: Db) => Promise<unknown>, options = {}): Promise<string[]> {
  const watched = openClient({ monitorCommands: true, ...options });
  const names: string[] = [];
  watched.on('commandStarted', (e: CommandStartedEvent) => names.push(e.commandName));
  try {
    await work(watched.db('module02'));
  } finally {
    await watched.close();
  }
  return names.filter((name) => name !== 'endSessions');
}

/** The server runs the next write, then closes the connection instead of answering. */
const loseNextReply = () =>
  client.db('admin').command({
    configureFailPoint: 'onPrimaryTransactionalWrite',
    mode: { times: 1 },
    data: { closeConnection: true },
  });

interface Counter {
  _id: string;
  n: number;
}

test('after a lost reply the driver repeats the write, and it counts once', { skip }, async () => {
  const counters = db.collection<Counter>('counters');
  await counters.insertOne({ _id: 'a', n: 0 });
  await loseNextReply();
  const sent = await commandsOf((d) =>
    d.collection<Counter>('counters').updateOne({ _id: 'a' }, { $inc: { n: 1 } }),
  );
  assert.deepEqual(sent, ['update', 'update']);
  assert.equal((await counters.findOne({ _id: 'a' }))?.n, 1);
});

test('a program that stops waiting does not stop the write', { skip }, async () => {
  const counters = db.collection<Counter>('counters');
  await counters.insertOne({ _id: 'b', n: 0 });
  await client.db('admin').command({
    configureFailPoint: 'failCommand',
    mode: { times: 1 },
    data: { failCommands: ['update'], blockConnection: true, blockTimeMS: 500 },
  });
  await assert.rejects(
    commandsOf(
      (d) => d.collection<Counter>('counters').updateOne({ _id: 'b' }, { $inc: { n: 1 } }),
      {
        retryWrites: false,
        socketTimeoutMS: 100,
      },
    ),
    MongoNetworkTimeoutError,
  );
  assert.equal((await counters.findOne({ _id: 'b' }))?.n, 0);
  await sleep(800);
  assert.equal((await counters.findOne({ _id: 'b' }))?.n, 1);
});

test('reading and writing back loses updates, $inc does not', { skip }, async () => {
  const counters = db.collection<Counter>('counters');
  await counters.insertMany([
    { _id: 'read-write', n: 0 },
    { _id: 'inc', n: 0 },
  ]);
  const values = await Promise.all(
    Array.from({ length: 20 }, () => counters.findOne({ _id: 'read-write' })),
  );
  await Promise.all(
    values.map((v) => counters.updateOne({ _id: 'read-write' }, { $set: { n: v!.n + 1 } })),
  );
  await Promise.all(values.map(() => counters.updateOne({ _id: 'inc' }, { $inc: { n: 1 } })));
  assert.equal((await counters.findOne({ _id: 'read-write' }))?.n, 1);
  assert.equal((await counters.findOne({ _id: 'inc' }))?.n, 20);
});

test('a condition in the filter protects the last ticket', { skip }, async () => {
  const shows = db.collection<{ _id: string; free: number }>('shows');
  await shows.insertOne({ _id: 'evening', free: 3 });
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      shows.updateOne({ _id: 'evening', free: { $gt: 0 } }, { $inc: { free: -1 } }),
    ),
  );
  assert.equal(results.filter((r) => r.modifiedCount === 1).length, 3);
  assert.equal((await shows.findOne({ _id: 'evening' }))?.free, 0);
});

test('each worker gets another job from findOneAndUpdate', { skip }, async () => {
  const jobs = db.collection<{ _id: number; state: string; worker?: number }>('jobs');
  await jobs.insertMany(Array.from({ length: 5 }, (_, _id) => ({ _id, state: 'waiting' })));
  const taken = await Promise.all(
    Array.from({ length: 8 }, (_, worker) =>
      jobs.findOneAndUpdate(
        { state: 'waiting' },
        { $set: { state: 'running', worker } },
        { sort: { _id: 1 }, returnDocument: 'after' },
      ),
    ),
  );
  const ids = taken.filter((job) => job !== null).map((job) => job._id);
  assert.deepEqual(ids.toSorted(), [0, 1, 2, 3, 4]);
});

test('updateOne changes fields, replaceOne exchanges the document', { skip }, async () => {
  const users = db.collection<{ _id: number; name?: string; city?: string }>('users');
  await users.insertOne({ _id: 1, name: 'Ada', city: 'Brno' });
  await users.updateOne({ _id: 1 }, { $set: { city: 'Praha' } });
  assert.deepEqual(await users.findOne({ _id: 1 }), { _id: 1, name: 'Ada', city: 'Praha' });
  await users.replaceOne({ _id: 1 }, { city: 'Ostrava' });
  assert.deepEqual(await users.findOne({ _id: 1 }), { _id: 1, city: 'Ostrava' });
});

test(
  'array filters change the matching items, and $slice keeps the newest entries',
  { skip },
  async () => {
    const orders = db.collection<{
      _id: number;
      items: { sku: string; state: string }[];
      log: string[];
    }>('orders');
    await orders.insertOne({
      _id: 1,
      items: [
        { sku: 'a', state: 'open' },
        { sku: 'b', state: 'open' },
        { sku: 'c', state: 'sent' },
      ],
      log: ['1', '2', '3'],
    });
    await orders.updateOne(
      { _id: 1 },
      { $set: { 'items.$[item].state': 'sent' }, $push: { log: { $each: ['4'], $slice: -3 } } },
      { arrayFilters: [{ 'item.state': 'open' }] },
    );
    const order = await orders.findOne({ _id: 1 });
    assert.deepEqual(
      order?.items.map((i) => i.state),
      ['sent', 'sent', 'sent'],
    );
    assert.deepEqual(order?.log, ['2', '3', '4']);
  },
);

test('an update with a pipeline can use the old values', { skip }, async () => {
  const prices = db.collection<{ _id: number; net: number; gross?: number }>('prices');
  await prices.insertOne({ _id: 1, net: 100 });
  await prices.updateOne({ _id: 1 }, [{ $set: { gross: { $multiply: ['$net', 1.21] } } }]);
  assert.equal((await prices.findOne({ _id: 1 }))?.gross, 121);
});

test('an upsert creates the document with the values of the filter', { skip }, async () => {
  const visits = db.collection<{ _id: string; n: number; first?: string }>('visits');
  for (const day of ['monday', 'tuesday']) {
    await visits.updateOne(
      { _id: 'home' },
      { $inc: { n: 1 }, $setOnInsert: { first: day } },
      { upsert: true },
    );
  }
  assert.deepEqual(await visits.findOne({ _id: 'home' }), { _id: 'home', first: 'monday', n: 2 });
});

test('an ordered insert stops at the first error, an unordered one goes on', { skip }, async () => {
  const documents = [{ _id: 1 }, { _id: 1 }, { _id: 2 }, { _id: 3 }];
  for (const [ordered, inserted] of [
    [true, 1],
    [false, 3],
  ] as const) {
    const target = db.collection<{ _id: number }>(`ordered-${ordered}`);
    await assert.rejects(
      target.insertMany(documents, { ordered }),
      (e) => e instanceof MongoBulkWriteError && e.insertedCount === inserted,
    );
    assert.equal(await target.countDocuments(), inserted);
  }
});

test(
  'one bulk write reaches several collections, but it is not a transaction',
  { skip },
  async () => {
    const sent = await commandsOf((d) =>
      d.client.bulkWrite([
        { name: 'insertOne', namespace: 'module02.bulk-orders', document: { _id: 1, total: 5 } },
        {
          name: 'updateOne',
          namespace: 'module02.bulk-stock',
          filter: { _id: 'a' },
          update: { $inc: { n: -1 } },
          upsert: true,
        },
      ] as never),
    );
    assert.deepEqual(sent, ['bulkWrite']);
    await assert.rejects(
      client.bulkWrite([
        {
          name: 'updateOne',
          namespace: 'module02.bulk-stock',
          filter: { _id: 'a' },
          update: { $inc: { n: -1 } },
        },
        { name: 'insertOne', namespace: 'module02.bulk-orders', document: { _id: 1, total: 7 } },
      ] as never),
    );
    assert.equal((await db.collection<Counter>('bulk-stock').findOne({ _id: 'a' }))?.n, -2);
  },
);

test('a cursor gets 101 documents first and the rest in further batches', { skip }, async () => {
  await db.collection('numbers').insertMany(Array.from({ length: 5000 }, (_, n) => ({ n })));
  const read = (batchSize?: number) =>
    commandsOf(async (d) => {
      const options = batchSize === undefined ? {} : { batchSize };
      let count = 0;
      for await (const _ of d.collection('numbers').find({}, options)) count += 1;
      assert.equal(count, 5000);
    });
  assert.deepEqual(await read(), ['find', 'getMore']);
  assert.equal((await read(1000)).filter((name) => name === 'getMore').length, 5);
});

test('skip reads everything before the page, a range starts at the page', { skip }, async () => {
  const numbers = db.collection('numbers');
  await numbers.createIndex({ n: 1 });
  const skipped = await numbers
    .find()
    .sort({ n: 1 })
    .skip(4000)
    .limit(10)
    .explain('executionStats');
  const ranged = await numbers
    .find({ n: { $gt: 3999 } })
    .sort({ n: 1 })
    .limit(10)
    .explain('executionStats');
  assert.equal(skipped['executionStats'].totalKeysExamined, 4010);
  assert.equal(ranged['executionStats'].totalKeysExamined, 10);
});

const slowFilter = { $where: 'sleep(20) || true' };

test('maxTimeMS stops a query on the server', { skip }, async () => {
  await assert.rejects(
    db.collection('numbers').find(slowFilter).maxTimeMS(50).toArray(),
    (e) => e instanceof MongoServerError && e.codeName === 'MaxTimeMSExpired',
  );
});

test('an AbortSignal stops the waiting of the program', { skip }, async () => {
  const started = performance.now();
  await assert.rejects(
    db
      .collection('numbers')
      .find(slowFilter, { signal: AbortSignal.timeout(100) })
      .toArray(),
  );
  assert.ok(performance.now() - started < 2000);
});

test('timeoutMS has no effect in version 8 of the Node.js driver', { skip }, async () => {
  await commandsOf((d) => d.collection('numbers').find(slowFilter).limit(5).toArray(), {
    timeoutMS: 1,
  });
});

test(
  'a write without confirmation reports success for a document that is refused',
  { skip },
  async () => {
    const target = db.collection<{ _id: number }>('unconfirmed');
    await target.insertOne({ _id: 1 });
    const result = await target.insertOne({ _id: 1 }, { writeConcern: { w: 0 } });
    assert.equal(result.acknowledged, false);
    assert.equal(await target.countDocuments(), 1);
  },
);
