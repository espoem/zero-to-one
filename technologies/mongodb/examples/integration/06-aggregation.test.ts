import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Db, Document, MongoClient } from 'mongodb';
import { optimize, run, type Stage } from '../lib/06-pipeline.ts';
import { openClient, removeDatabase, skip } from './support.ts';

const ORDERS = [
  { _id: 1, city: 'Brno', customer: 'ada', total: 30, items: ['shoe', 'lamp'] },
  { _id: 2, city: 'Praha', customer: 'bob', total: 50, items: ['lamp'] },
  { _id: 3, city: 'Brno', customer: 'ada', total: 20, items: [] },
  { _id: 4, city: 'Brno', customer: 'cyril', total: 40, items: ['shoe'] },
];

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module06');
  await db.dropDatabase();
  await db.collection<{ _id: number }>('orders').insertMany(ORDERS);
  await db.collection<{ _id: string; name: string }>('customers').insertMany([
    { _id: 'ada', name: 'Ada' },
    { _id: 'bob', name: 'Bob' },
  ]);
});
after(() => removeDatabase(client, 'module06'));

const orders = (pipeline: Document[]): Promise<Document[]> =>
  db.collection('orders').aggregate(pipeline).toArray();

test('the server and our pipeline give the same documents', { skip }, async () => {
  const pipelines: Stage[][] = [
    [{ $unwind: '$items' }, { $match: { city: 'Brno' } }, { $sort: { items: 1, _id: -1 } }],
    [{ $sort: { total: -1 } }, { $limit: 2 }, { $match: { city: 'Brno' } }],
    [{ $set: { place: '$city' } }, { $sort: { _id: -1 } }, { $match: { place: 'Brno' } }],
  ];
  for (const pipeline of pipelines) {
    const expected = await orders(pipeline as Document[]);
    assert.deepEqual(run(ORDERS, pipeline), expected);
    assert.deepEqual(run(ORDERS, optimize(pipeline)), expected);
  }
});

test('the server moves a filter to the front, so an index can serve it', { skip }, async () => {
  await db.collection('orders').createIndex({ city: 1 });
  const plan = await db
    .collection('orders')
    .aggregate([{ $set: { double: { $multiply: ['$total', 2] } } }, { $match: { city: 'Brno' } }])
    .explain();
  assert.match(JSON.stringify(plan), /"IXSCAN"/);
});

test('$group ignores missing values in $avg and counts all documents', { skip }, async () => {
  const [row] = await db
    .aggregate([
      { $documents: [{ v: 10 }, { v: 20 }, {}] },
      { $group: { _id: null, average: { $avg: '$v' }, count: { $sum: 1 } } },
    ])
    .toArray();
  assert.deepEqual(row, { _id: null, average: 15, count: 3 });
});

test('$lookup keeps orders without a customer, $unwind after it drops them', { skip }, async () => {
  const lookup = {
    $lookup: { from: 'customers', localField: 'customer', foreignField: '_id', as: 'who' },
  };
  const joined = await orders([lookup, { $sort: { _id: 1 } }]);
  assert.deepEqual(
    joined.map((o) => o['who'].length),
    [1, 1, 1, 0],
  );
  assert.equal((await orders([lookup, { $unwind: '$who' }])).length, 3);
  const all = { $unwind: { path: '$who', preserveNullAndEmptyArrays: true } };
  assert.equal((await orders([lookup, all])).length, 4);
});

test(
  '$setWindowFields adds a running total and a rank without joining rows',
  { skip },
  async () => {
    const rows = await orders([
      {
        $setWindowFields: {
          partitionBy: '$city',
          sortBy: { _id: 1 },
          output: { running: { $sum: '$total', window: { documents: ['unbounded', 'current'] } } },
        },
      },
      { $setWindowFields: { sortBy: { total: -1 }, output: { place: { $rank: {} } } } },
      { $sort: { _id: 1 } },
    ]);
    assert.deepEqual(
      rows.map((r) => r['running']),
      [30, 50, 50, 90],
    );
    assert.deepEqual(
      rows.map((r) => r['place']),
      [3, 1, 4, 2],
    );
  },
);

test('$facet answers several questions about the same documents', { skip }, async () => {
  const [page] = await orders([
    { $match: { total: { $gte: 30 } } },
    {
      $facet: {
        cities: [{ $sortByCount: '$city' }],
        first: [{ $sort: { total: -1 } }, { $limit: 1 }, { $project: { total: 1 } }],
      },
    },
  ]);
  assert.deepEqual(page, {
    cities: [
      { _id: 'Brno', count: 2 },
      { _id: 'Praha', count: 1 },
    ],
    first: [{ _id: 2, total: 50 }],
  });
});

test('$merge can run again without counting twice, if it replaces', { skip }, async () => {
  const report = (whenMatched: unknown) =>
    orders([
      { $group: { _id: '$city', total: { $sum: '$total' } } },
      { $merge: { into: 'cities', whenMatched, whenNotMatched: 'insert' } },
    ]);
  const brno = async () =>
    (await db.collection<{ _id: string }>('cities').findOne({ _id: 'Brno' })) as Document;
  await report('replace');
  await report('replace');
  assert.equal((await brno())['total'], 90);
  await report([{ $set: { total: { $add: ['$total', '$$new.total'] } } }]);
  assert.equal((await brno())['total'], 180);
});

test('$graphLookup follows references to any depth', { skip }, async () => {
  const staff = db.collection<{ _id: string; boss?: string }>('staff');
  await staff.insertMany([
    { _id: 'eva' },
    { _id: 'jan', boss: 'eva' },
    { _id: 'ota', boss: 'jan' },
  ]);
  const [eva] = await staff
    .aggregate([
      { $match: { _id: 'eva' } },
      {
        $graphLookup: {
          from: 'staff',
          startWith: '$_id',
          connectFromField: '_id',
          connectToField: 'boss',
          as: 'team',
          depthField: 'level',
        },
      },
    ])
    .toArray();
  const team = (eva!['team'] as Document[]).map((p) => [p['_id'], Number(p['level'])]);
  assert.deepEqual(team.toSorted(), [
    ['jan', 0],
    ['ota', 1],
  ]);
});

test('$densify and $fill close gaps in a series', { skip }, async () => {
  const rows = await db
    .aggregate([
      {
        $documents: [
          { day: 1, stock: 5 },
          { day: 4, stock: 2 },
        ],
      },
      { $densify: { field: 'day', range: { step: 1, bounds: 'full' } } },
      { $fill: { sortBy: { day: 1 }, output: { stock: { method: 'locf' } } } },
    ])
    .toArray();
  assert.deepEqual(
    rows.map((r) => [r['day'], r['stock']]),
    [
      [1, 5],
      [2, 5],
      [3, 5],
      [4, 2],
    ],
  );
});

test('$push cannot write to the disk', { skip }, async () => {
  const name = 'internalQueryMaxPushBytes';
  const admin = client.db('admin');
  const { [name]: usual } = await admin.command({ getParameter: 1, [name]: 1 });
  await admin.command({ setParameter: 1, [name]: 100 });
  try {
    await assert.rejects(orders([{ $group: { _id: null, all: { $push: '$$ROOT' } } }]), {
      codeName: 'ExceededMemoryLimit',
    });
  } finally {
    await admin.command({ setParameter: 1, [name]: usual });
  }
});
