import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Collection, Db, Document, MongoClient } from 'mongodb';
import { PlanCache } from '../lib/05-plan-cache.ts';
import { openClient, skip } from './support.ts';

let client: MongoClient;
let db: Db;
let orders: Collection;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module05');
  await db.dropDatabase();
  orders = db.collection('orders');
  await orders.insertMany(
    Array.from({ length: 20_000 }, (_, n) => ({
      state: n < 19_900 ? 'done' : 'open',
      customer: n % 1000,
      note: 'x'.repeat(100),
    })),
  );
  await orders.createIndexes([{ key: { state: 1 } }, { key: { customer: 1 } }]);
});
after(async () => {
  if (skip) return;
  await db.command({ profile: 0 });
  await db.dropDatabase();
  await client.close();
});

const profile = (filter: Document): Promise<Document[]> =>
  db.collection('system.profile').find(filter).sort({ ts: 1 }).toArray();

/** Query settings reach all members after a short time. */
async function eventually(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 50 && !(await check()); i++) await sleep(100);
  assert.ok(await check());
}

test('explain shows the chosen plan, the rejected plans and the work', { skip }, async () => {
  const plan = await orders.find({ state: 'open', customer: 905 }).explain('allPlansExecution');
  const { winningPlan, rejectedPlans } = plan['queryPlanner'];
  assert.equal(winningPlan.stage, 'FETCH');
  assert.equal(winningPlan.inputStage.stage, 'IXSCAN');
  assert.equal(winningPlan.inputStage.indexName, 'customer_1');
  assert.equal(rejectedPlans[0].inputStage.indexName, 'state_1');
  assert.equal(plan['executionStats'].totalDocsExamined, 20);
  assert.equal(plan['executionStats'].nReturned, 1);
});

test('a search by _id needs no planning', { skip }, async () => {
  const first = await orders.findOne();
  const plan = await orders.find({ _id: first!._id }).explain();
  assert.equal(plan['queryPlanner'].winningPlan.stage, 'EXPRESS_IXSCAN');
});

test(
  'the server plans, confirms, reuses and replaces a plan like our cache',
  { skip },
  async () => {
    const few = {
      filter: { state: 'open', customer: { $gte: 0 } },
      works: { state: 101, customer: 20_001 },
    };
    const many = {
      filter: { state: 'done', customer: { $gte: 999 } },
      works: { state: 19_901, customer: 21 },
    };
    const ours = new PlanCache();
    await db.command({ profile: 2 });
    const expected: string[] = [];
    for (const { filter, works } of [few, few, few, many, many]) {
      await orders.find(filter).comment('cache').toArray();
      expected.push(ours.run('q', works).how);
    }
    await db.command({ profile: 0 });
    const seen = (await profile({ 'command.comment': 'cache' })).map((entry) => {
      if (entry['replanned'] === true) return 'replanned';
      return entry['fromPlanCache'] === true ? 'cached' : 'planned';
    });
    assert.deepEqual(seen, expected);
    assert.deepEqual(seen, ['planned', 'planned', 'cached', 'replanned', 'cached']);
    const [entry] = await orders.aggregate([{ $planCacheStats: {} }]).toArray();
    assert.equal(entry!['isActive'], true);
    assert.equal(entry!['works'], ours.entry('q')!.works);

    // The cached plan uses one index, and explain shows the other one: it ignores the cache.
    assert.equal(entry!['cachedPlan'].inputStage.indexName, 'customer_1');
    const { winningPlan } = (await orders.find(few.filter).explain())['queryPlanner'];
    assert.equal(winningPlan.inputStage.indexName, 'state_1');
    assert.equal(winningPlan.isCached, false);
  },
);

test('a new index empties the plan cache of the collection', { skip }, async () => {
  await orders.createIndex({ customer: 1, state: 1 });
  assert.equal((await orders.aggregate([{ $planCacheStats: {} }]).toArray()).length, 0);
  await orders.dropIndex('customer_1_state_1');
});

test('query settings choose the index for a shape, and win over a hint', { skip }, async () => {
  const admin = client.db('admin');
  const shape = { find: 'orders', filter: { state: 'open', customer: 5 }, $db: 'module05' };
  const usedIndex = async (): Promise<string> => {
    const plan = await orders.find({ state: 'open', customer: 7 }).hint('customer_1').explain();
    return plan['queryPlanner'].winningPlan.inputStage.indexName;
  };
  assert.equal(await usedIndex(), 'customer_1');
  const indexHints = { ns: { db: 'module05', coll: 'orders' }, allowedIndexes: ['state_1'] };
  await admin.command({ setQuerySettings: shape, settings: { indexHints } });
  try {
    await eventually(async () => (await usedIndex()) === 'state_1');
    await admin.command({ setQuerySettings: shape, settings: { reject: true } });
    await eventually(() =>
      orders
        .find({ state: 'open', customer: 8 })
        .toArray()
        .then(
          () => false,
          (error: { codeName?: string }) => error.codeName === 'QueryRejectedBySettings',
        ),
    );
    assert.ok(await orders.findOne({ customer: 8 }));
  } finally {
    await admin.command({ removeQuerySettings: shape });
  }
});

test('a large sort goes to the disk, or fails if this is forbidden', { skip }, async () => {
  const admin = client.db('admin');
  const name = 'internalQueryMaxBlockingSortMemoryUsageBytes';
  const { [name]: usual } = await admin.command({ getParameter: 1, [name]: 1 });
  await admin.command({ setParameter: 1, [name]: 100_000 });
  try {
    const plan = await orders.find().sort({ note: 1 }).explain('executionStats');
    assert.equal(plan['executionStats'].executionStages.usedDisk, true);
    await assert.rejects(orders.find({}, { allowDiskUse: false }).sort({ note: 1 }).toArray(), {
      codeName: 'QueryExceededMemoryLimitNoDiskUseAllowed',
    });
    const top = await orders.find().sort({ note: 1 }).limit(10).explain('executionStats');
    assert.equal(top['executionStats'].executionStages.usedDisk, false);
  } finally {
    await admin.command({ setParameter: 1, [name]: usual });
  }
});

test('the profiler records operations above the limit', { skip }, async () => {
  await db.command({ profile: 1, filter: { docsExamined: { $gt: 1000 } } });
  await orders.findOne({ customer: 5 });
  await orders.find({ note: 'none' }).comment('slow').toArray();
  await db.command({ profile: 0 });
  const [entry, ...others] = await profile({ 'command.comment': 'slow' });
  assert.equal(entry!['planSummary'], 'COLLSCAN');
  assert.equal(entry!['docsExamined'], 20_000);
  assert.equal(others.length, 0);
  assert.equal(
    await db
      .collection('system.profile')
      .countDocuments({ 'command.filter.customer': 5, 'command.limit': 1 }),
    0,
  );
});

test('$queryStats counts sampled queries by their shape', { skip }, async () => {
  const admin = client.db('admin');
  const name = 'internalQueryStatsSampleRate';
  const { [name]: usual } = await admin.command({ getParameter: 1, [name]: 1 });
  await admin.command({ setParameter: 1, [name]: 1 });
  try {
    for (const customer of [1, 2, 3]) await orders.find({ customer }).toArray();
    const stats = await admin
      .aggregate([{ $queryStats: {} }, { $match: { 'key.queryShape.cmdNs.db': 'module05' } }])
      .toArray();
    const shape = stats.find((s) => 'customer' in (s['key'].queryShape.filter ?? {}));
    assert.ok(Number(shape!['metrics'].execCount) >= 3);
    assert.match(JSON.stringify(shape!['key'].queryShape.filter), /\?number/);
  } finally {
    await admin.command({ setParameter: 1, [name]: usual });
  }
});

test('serverStatus shows the size and the misses of the cache', { skip }, async () => {
  const { wiredTiger } = await db.admin().serverStatus();
  const cache = wiredTiger.cache;
  assert.equal(cache['maximum bytes configured'], 256 * 1024 * 1024);
  assert.ok(cache['bytes currently in the cache'] > 0);
  assert.ok(cache['pages requested from the cache'] >= cache['pages read into cache']);
});
