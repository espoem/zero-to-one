import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Collection, MongoClient } from 'mongodb';
import { inContainer, openClient, skip } from './support.ts';

interface Item {
  _id: string;
  n: number;
}

const PORTS = [27017, 27018, 27019];

let client: MongoClient;
let items: Collection<Item>;
const direct = new Map<number, MongoClient>();

before(async () => {
  if (skip) return;
  client = openClient();
  items = client.db('module08').collection('items');
  for (const port of PORTS) {
    const options = { directConnection: true, readPreference: 'secondaryPreferred' } as const;
    direct.set(port, openClient(options, `mongodb://127.0.0.1:${port}/`));
  }
});
beforeEach(async () => {
  if (skip) return;
  await until(async () => (await primaryPort()) === 27017);
  await items.deleteMany({}, { writeConcern: { w: 3 } });
});
after(async () => {
  if (skip) return;
  await until(async () => (await primaryPort()) === 27017);
  await client.db('module08').dropDatabase();
  for (const each of [client, ...direct.values()]) await each.close();
});

async function until(condition: () => Promise<boolean>): Promise<void> {
  while (!(await condition().catch(() => false))) await sleep(200);
}

const itemsOf = (port: number): Collection<Item> =>
  direct.get(port)!.db('module08').collection<Item>('items');

async function primaryPort(): Promise<number | undefined> {
  const hello = await client.db('admin').command({ hello: 1 });
  return hello['isWritablePrimary'] === true ? Number(hello['me'].split(':')[1]) : undefined;
}

/** Stops a part of the replication on the given members while the work runs. */
async function stopped(part: string, ports: number[], work: () => Promise<void>): Promise<void> {
  const set = async (mode: string): Promise<void> => {
    for (const port of ports) {
      const admin = direct.get(port)!.db('admin');
      await admin.command({ configureFailPoint: part, mode });
    }
  };
  await set('alwaysOn');
  try {
    await work();
  } finally {
    await set('off');
  }
}

test('the log stores the result of $inc, not the command', { skip }, async () => {
  await items.insertOne({ _id: 'a', n: 5 });
  await items.updateOne({ _id: 'a' }, { $inc: { n: 2 } });
  const log = client.db('local').collection('oplog.rs');
  const entry = await log.findOne({ ns: 'module08.items', op: 'u' }, { sort: { $natural: -1 } });
  assert.deepEqual(entry?.['o'].diff, { u: { n: 7 } });
});

test('updateMany writes one entry for each document', { skip }, async () => {
  await items.insertMany([1, 2, 3].map((n) => ({ _id: `many${n}`, n })));
  await items.updateMany({}, { $set: { n: 0 } });
  const log = client.db('local').collection('oplog.rs');
  const updates = await log
    .aggregate([
      { $match: { $or: [{ op: 'u' }, { 'o.applyOps.op': 'u' }] } },
      { $set: { single: { $ifNull: ['$o.applyOps', [{ o2: '$o2' }]] } } },
      { $unwind: '$single' },
      { $match: { 'single.o2._id': { $in: ['many1', 'many2', 'many3'] } } },
    ])
    .toArray();
  assert.equal(updates.filter(({ single }) => single.op !== 'i').length, 3);
});

test(
  'a stopped secondary shows old data, and a write for all members waits',
  { skip },
  async () => {
    await items.insertOne({ _id: 'a', n: 1 }, { writeConcern: { w: 3 } });
    await stopped('stopReplProducer', [27019], async () => {
      await items.updateOne({ _id: 'a' }, { $set: { n: 2 } }, { writeConcern: { w: 'majority' } });
      assert.equal((await itemsOf(27019).findOne({ _id: 'a' }))?.n, 1);
      await assert.rejects(
        items.updateOne(
          { _id: 'a' },
          { $set: { n: 3 } },
          { writeConcern: { w: 3, wtimeoutMS: 500 } },
        ),
        { codeName: 'WriteConcernTimeout' },
      );
    });
  },
);

test('without a majority a write stays visible for local reads only', { skip }, async () => {
  await items.insertOne({ _id: 'a', n: 1 }, { writeConcern: { w: 3 } });
  await stopped('stopReplProducer', [27018, 27019], async () => {
    await items.updateOne({ _id: 'a' }, { $set: { n: 2 } }, { writeConcern: { w: 1 } });
    const read = (level: 'local' | 'majority') =>
      items.findOne({ _id: 'a' }, { readConcern: { level } });
    assert.equal((await read('local'))?.n, 2);
    assert.equal((await read('majority'))?.n, 1);
  });
});

test('a majority has the write in its log before it can be read there', { skip }, async () => {
  await items.insertOne({ _id: 'a', n: 1 }, { writeConcern: { w: 3 } });
  await stopped('pauseOplogApplication', [27018, 27019], async () => {
    // A member that already waits for work still takes one group of writes.
    await items.insertOne({ _id: 'b', n: 1 }, { writeConcern: { w: 1 } });
    await sleep(500);
    await items.updateOne({ _id: 'a' }, { $set: { n: 2 } }, { writeConcern: { w: 'majority' } });
    assert.equal((await itemsOf(27018).findOne({ _id: 'a' }))?.n, 1);
  });
});

test('writes go on during a planned change of the primary', { skip }, async () => {
  await items.insertOne({ _id: 'a', n: 0 });
  let running = true;
  let done = 0;
  const writer = (async () => {
    while (running) {
      await items.updateOne({ _id: 'a' }, { $inc: { n: 1 } });
      done += 1;
    }
  })();
  await client.db('admin').command({ replSetStepDown: 5, secondaryCatchUpPeriodSecs: 3 });
  await until(async () => (await primaryPort()) !== undefined);
  assert.notEqual(await primaryPort(), 27017);
  running = false;
  await writer;
  assert.equal((await items.findOne({ _id: 'a' }))?.n, done);
});

test('a write that no other member has is undone after a crash', { skip }, async () => {
  await items.insertOne({ _id: 'safe', n: 1 }, { writeConcern: { w: 3 } });
  await stopped('stopReplProducer', [27018, 27019], async () => {
    await items.insertOne({ _id: 'lost', n: 1 }, { writeConcern: { w: 1, journal: true } });
    inContainer('zto-mongo', 'sh', '-c', 'kill -9 $(cat /data/27017.pid)');
  });
  await until(async () => (await primaryPort()) !== undefined);
  await items.insertOne({ _id: 'new', n: 1 });
  const start = [
    'mongod --replSet rs0 --port 27017 --dbpath /data/27017 --bind_ip_all',
    '--wiredTigerCacheSizeGB 0.25 --setParameter enableTestCommands=1',
    '--fork --logpath /data/27017.log --logappend --pidfilepath /data/27017.pid',
  ].join(' ');
  inContainer('zto-mongo', 'sh', '-c', `${start} > /dev/null`);
  await until(async () => (await itemsOf(27017).countDocuments({ _id: 'new' })) === 1);
  const ids = (await itemsOf(27017).find().sort({ _id: 1 }).toArray()).map(({ _id }) => _id);
  assert.deepEqual(ids, ['new', 'safe']);
  const files = inContainer('zto-mongo', 'sh', '-c', 'ls /data/27017/rollback/*');
  assert.match(files, /removed\..*\.bson/);
});
