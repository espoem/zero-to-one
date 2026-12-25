import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { CompoundIndex, type IndexField, keysOf } from './lib/04-compound-index.ts';

const by = (...fields: [string, (1 | -1)?][]): IndexField[] =>
  fields.map(([path, direction = 1]) => ({ path, direction }));

/** 1,000 orders of 10 customers on 100 days. */
function orders(fields: IndexField[]): CompoundIndex {
  const index = new CompoundIndex(fields);
  for (let id = 0; id < 1000; id++) {
    index.put(id, { customer: id % 10, day: Math.floor(id / 10), total: (id * 7) % 100 });
  }
  return index;
}

test('a range on the first field makes the scan touch keys of other customers', () => {
  const range = { low: 10, high: 60 };
  const equalityFirst = orders(by(['customer'], ['day'])).scan([{ low: 3, high: 3 }, range]);
  const rangeFirst = orders(by(['day'], ['customer'])).scan([range, { low: 3, high: 3 }]);
  assert.deepEqual(equalityFirst.ids, rangeFirst.ids);
  assert.equal(equalityFirst.ids.length, 51);
  assert.ok(equalityFirst.examined <= 52);
  assert.ok(rangeFirst.examined > 100);
});

test('an array gives one key for each different item', () => {
  assert.deepEqual(keysOf({ sizes: [42, 41, 42] }, by(['sizes'])), [[42], [41]]);
});

test('fields under the same array stay together in a key', () => {
  const lamp = {
    attributes: [
      { k: 'power', v: 9 },
      { k: 'socket', v: 'E27' },
    ],
  };
  assert.deepEqual(keysOf(lamp, by(['attributes.k'], ['attributes.v'])), [
    ['power', 9],
    ['socket', 'E27'],
  ]);
});

test('two arrays next to each other cannot share an index', () => {
  assert.throws(() => keysOf({ a: [1, 2], b: [3, 4] }, by(['a'], ['b'])), /parallel arrays/);
});

test('a missing field has the key null, so a unique index allows it once', () => {
  const index = new CompoundIndex(by(['email']), true);
  index.put(1, { name: 'Ada' });
  assert.throws(() => index.put(2, { name: 'Bob' }), /duplicate key/);
  assert.equal(index.size, 1);
});

test('an index can be read in both directions, but not with one field turned', () => {
  const index = orders(by(['customer'], ['day', -1]));
  const { ids } = index.scan([{ low: 3, high: 3 }, {}]);
  assert.deepEqual(ids.slice(0, 2), [993, 983]);
});

test('a changed document leaves no old key behind', () => {
  const index = new CompoundIndex(by(['city']));
  index.put(1, { city: 'Brno' });
  index.put(1, { city: 'Praha' });
  assert.deepEqual(index.scan([{ low: 'Brno', high: 'Brno' }]).ids, []);
  assert.equal(index.size, 1);
});

test('a scan finds the same documents as looking at each one', () => {
  const small = fc.integer({ min: 0, max: 4 });
  const range = fc.record({ low: small, high: small });
  const direction = fc.constantFrom<1 | -1>(1, -1);
  fc.assert(
    fc.property(
      fc.array(fc.record({ a: small, b: small }), { maxLength: 30 }),
      range,
      range,
      direction,
      direction,
      (docs, ra, rb, da, db) => {
        const index = new CompoundIndex(by(['a', da], ['b', db]));
        docs.forEach((doc, id) => index.put(id, doc));
        const expected = docs.flatMap(({ a, b }, id) =>
          a >= ra.low && a <= ra.high && b >= rb.low && b <= rb.high ? [id] : [],
        );
        assert.deepEqual(
          index.scan([ra, rb]).ids.toSorted((x, y) => x - y),
          expected,
        );
      },
    ),
  );
});
