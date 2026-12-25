import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import type { Document } from './lib/01-bson-format.ts';
import { optimize, run, type Stage } from './lib/06-pipeline.ts';

const orders: Document[] = [
  { _id: 1, city: 'Brno', items: ['shoe', 'lamp'] },
  { _id: 2, city: 'Praha', items: [] },
  { _id: 3, city: 'Brno', items: ['lamp'] },
  { _id: 4, city: 'Brno' },
];
const brno: Stage = { $match: { city: 'Brno' } };
const ids = (pipeline: Stage[]) => run(orders, pipeline).map((document) => document['_id']);

test('$unwind drops documents with an empty or missing array', () => {
  assert.deepEqual(ids([{ $unwind: '$items' }]), [1, 1, 3]);
});

test('a limit before a filter gives another result than after it', () => {
  const first: Stage = { $limit: 2 };
  assert.deepEqual(ids([first, brno]), [1]);
  assert.deepEqual(ids([brno, first]), [1, 3]);
  assert.deepEqual(optimize([first, brno]), [first, brno]);
});

test('a filter moves before the sort, but not before the stage that creates its field', () => {
  const sort: Stage = { $sort: { _id: 1 } };
  const place: Stage = { $set: { place: '$city' } };
  const byPlace: Stage = { $match: { place: 'Brno' } };
  assert.deepEqual(optimize([place, sort, byPlace]), [place, byPlace, sort]);
});

test('a pipeline without a sort stops reading when the limit is reached', () => {
  let read = 0;
  const source = Iterator.from(orders).map((order) => {
    read += 1;
    return order;
  });
  run(source, [brno, { $limit: 1 }]);
  assert.equal(read, 1);
});

test('an optimized pipeline gives the same documents in the same order', () => {
  const name = fc.constantFrom('a', 'b', 'c');
  const small = fc.integer({ min: 0, max: 2 });
  const value = fc.oneof(small, fc.array(small, { maxLength: 3 }));
  const document = fc.record({ a: value, b: value, c: value }, { requiredKeys: [] });
  const path = name.map((n): `$${string}` => `$${n}`);
  const direction = fc.constantFrom<1 | -1>(1, -1);
  const stage: fc.Arbitrary<Stage> = fc.oneof(
    fc.record({ $match: fc.dictionary(name, small, { maxKeys: 2 }) }),
    fc.record({ $set: fc.dictionary(name, fc.oneof(path, small), { maxKeys: 2 }) }),
    fc.record({ $unwind: path }),
    fc.record({ $sort: fc.dictionary(name, direction, { minKeys: 1, maxKeys: 2 }) }),
    fc.record({ $limit: fc.integer({ min: 1, max: 5 }) }),
  );
  fc.assert(
    fc.property(fc.array(document), fc.array(stage, { maxLength: 6 }), (documents, pipeline) => {
      assert.deepEqual(run(documents, optimize(pipeline)), run(documents, pipeline));
    }),
  );
});
