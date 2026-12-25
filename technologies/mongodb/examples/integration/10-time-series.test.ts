import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Collection, Db, Document, MongoClient } from 'mongodb';
import { pack } from '../lib/10-time-buckets.ts';
import { openClient, removeDatabase, skip } from './support.ts';

interface Reading {
  at: Date;
  sensor: string;
  value?: number | null;
}

const START = Date.UTC(2026, 0, 1);

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module10ts');
  await db.dropDatabase();
});
after(() => removeDatabase(client, 'module10ts'));

async function filled(name: string, readings: Reading[]): Promise<Collection<Reading>> {
  const timeseries = { timeField: 'at', metaField: 'sensor', granularity: 'seconds' };
  await db.createCollection<Reading>(name, { timeseries });
  const collection = db.collection<Reading>(name);
  await collection.insertMany(readings);
  return collection;
}

const reading = (second: number, sensor = 'a', value: number | null = second): Reading => ({
  at: new Date(START + second * 1000),
  sensor,
  value,
});

async function buckets(name: string): Promise<number> {
  return (await db.command({ collStats: name }))['timeseries'].bucketCount;
}

test('the server makes as many buckets as our function', { skip }, async () => {
  const sets = {
    steady: Array.from({ length: 2500 }, (_, n) => reading(n)),
    many_sources: Array.from({ length: 50 }, (_, n) => reading(n, `sensor${n}`)),
    two_hours: [reading(0), reading(3599), reading(3600), reading(7200)],
  };
  for (const [name, readings] of Object.entries(sets)) {
    await filled(name, readings);
    const measurements = readings.map(({ at, sensor }) => ({
      meta: sensor,
      time: at.getTime() / 1000,
      types: { value: 'double' },
    }));
    assert.equal(await buckets(name), pack(measurements, 3600).length, name);
  }
});

test('null instead of a missing field makes more buckets', { skip }, async () => {
  const every = (n: number) => n % 2 === 0;
  const withNull = Array.from({ length: 100 }, (_, n) => reading(n, 'a', every(n) ? 1.5 : null));
  await filled('with_null', withNull);
  await filled(
    'without',
    withNull.map(({ at, sensor, value }) =>
      value === null ? { at, sensor } : { at, sensor, value: value! },
    ),
  );
  assert.equal(await buckets('without'), 1);
  assert.ok((await buckets('with_null')) > 1);
});

test('a measurement cannot be changed by its value or time', { skip }, async () => {
  const collection = await filled('fixed', [reading(0)]);
  await assert.rejects(collection.updateMany({ value: 0 }, { $set: { value: 1 } }));
  await collection.updateMany({ sensor: 'a' }, { $set: { sensor: 'b' } });
  assert.equal(await collection.countDocuments({ sensor: 'b' }), 1);
});

test('a change stream is not possible', { skip }, async () => {
  const collection = await filled('watched', [reading(0)]);
  await assert.rejects(collection.watch().next(), { codeName: 'CommandNotSupported' });
});

test('a moving average uses the values of the last ten seconds', { skip }, async () => {
  const collection = await filled(
    'average',
    Array.from({ length: 60 }, (_, n) => reading(n)),
  );
  const rows = await collection
    .aggregate([
      {
        $setWindowFields: {
          partitionBy: '$sensor',
          sortBy: { at: 1 },
          output: { mean: { $avg: '$value', window: { range: [-9, 'current'], unit: 'second' } } },
        },
      },
      { $sort: { at: 1 } },
    ])
    .toArray();
  assert.equal(rows[59]!['mean'], (50 + 59) / 2);
});

test('the automatic index does not help with a part of the source', { skip }, async () => {
  const collection = db.collection('parts');
  await db.createCollection('parts', { timeseries: { timeField: 'at', metaField: 'sensor' } });
  await collection.insertMany(
    Array.from({ length: 50 }, (_, n) => ({ at: new Date(START), sensor: { id: n }, value: n })),
  );
  // CLUSTERED_IXSCAN is something else: it reads the buckets of all sources in this time.
  const usesIndex = async (filter: Document): Promise<boolean> =>
    JSON.stringify(await collection.find(filter).explain()).includes('"IXSCAN"');
  const at = { $gte: new Date(START) };
  assert.equal(await usesIndex({ sensor: { id: 7 }, at }), true);
  assert.equal(await usesIndex({ 'sensor.id': 7, at }), false);
  await collection.createIndex({ 'sensor.id': 1, at: 1 });
  assert.equal(await usesIndex({ 'sensor.id': 7, at }), true);
});

test('the time span of a bucket can only grow', { skip }, async () => {
  await filled('span', [reading(0)]);
  await db.command({ collMod: 'span', timeseries: { granularity: 'minutes' } });
  await assert.rejects(db.command({ collMod: 'span', timeseries: { granularity: 'seconds' } }));
});
