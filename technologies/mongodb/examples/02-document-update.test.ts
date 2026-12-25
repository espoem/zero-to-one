import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import type { Document } from './lib/01-bson-format.ts';
import { applyUpdate } from './lib/02-document-update.ts';

const order = { _id: 1, customer: { name: 'Ada' }, items: [{ sku: 'a', count: 1 }], tags: ['new'] };

test('a path reaches into documents and arrays', () => {
  const next = applyUpdate(order, {
    $set: { 'customer.city': 'Brno' },
    $inc: { 'items.0.count': 2 },
  });
  assert.deepEqual(next, {
    ...order,
    customer: { name: 'Ada', city: 'Brno' },
    items: [{ sku: 'a', count: 3 }],
  });
});

test('$set with a document replaces it, a path changes one field', () => {
  assert.deepEqual(applyUpdate(order, { $set: { customer: { city: 'Brno' } } })['customer'], {
    city: 'Brno',
  });
});

test('missing documents and lists are created', () => {
  assert.deepEqual(applyUpdate({}, { $set: { 'a.b.c': 1 }, $push: { list: 2 }, $inc: { n: 5 } }), {
    a: { b: { c: 1 } },
    n: 5,
    list: [2],
  });
});

test('$push adds a value again, $addToSet only once', () => {
  assert.deepEqual(applyUpdate(order, { $push: { tags: 'new' } })['tags'], ['new', 'new']);
  assert.deepEqual(applyUpdate(order, { $addToSet: { tags: 'new' } })['tags'], ['new']);
});

test('$unset of a missing path creates nothing', () => {
  assert.deepEqual(applyUpdate({ a: 1 }, { $unset: { 'b.c': '' } }), { a: 1 });
  assert.deepEqual(applyUpdate(order, { $unset: { 'customer.name': '' } })['customer'], {});
});

test('two operators on overlapping paths are refused', () => {
  assert.throws(
    () => applyUpdate(order, { $set: { customer: {} }, $inc: { 'customer.visits': 1 } }),
    /conflict/,
  );
  assert.throws(() => applyUpdate({ n: 1 }, { $set: { n: 5 }, $inc: { n: 1 } }), /conflict/);
});

test('if one operator fails, the document stays as it was', () => {
  const before = structuredClone(order);
  assert.throws(
    () => applyUpdate(order, { $set: { status: 'paid' }, $inc: { 'customer.name': 1 } }),
    /\$inc/,
  );
  assert.deepEqual(order, before);
});

test('the order of increments does not matter', () => {
  const amounts = fc.array(fc.integer({ min: -1000, max: 1000 }));
  fc.assert(
    fc.property(amounts, (list) => {
      const run = (steps: number[]): Document =>
        steps.reduce<Document>((doc, n) => applyUpdate(doc, { $inc: { n } }), { n: 0 });
      assert.deepEqual(run(list), run(list.toReversed()));
    }),
  );
});
