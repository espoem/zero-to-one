import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { TagIndex, tokensOf } from './lib/12-encrypted-index.ts';

const key = Buffer.from('a key for tests');

test('equal values have different tags, so a thief cannot count them', () => {
  const index = new TagIndex();
  const [token] = tokensOf(key, 'diabetes', 1);
  for (const id of ['a', 'b', 'c']) index.add(id, token!);
  assert.equal(new Set(index.stolen).size, 3);
  assert.deepEqual(index.find([token!]), ['a', 'b', 'c']);
});

test('a fixed token for a value shows how often it occurs', () => {
  const values = ['flu', 'diabetes', 'flu', 'flu'];
  const tokens = values.map((value) => tokensOf(key, value, 1)[0]!.toString('hex'));
  assert.equal(tokens.filter((token) => token === tokens[0]).length, 3);
});

test('another key finds nothing', () => {
  const index = new TagIndex();
  index.add('a', tokensOf(key, 'flu', 1)[0]!);
  assert.deepEqual(index.find(tokensOf(Buffer.from('a guess'), 'flu', 1)), []);
});

test('more partitions give the same documents and need more tokens', () => {
  const value = fc.constantFrom('flu', 'cold', 'diabetes');
  const entry = fc.record({ value, partition: fc.nat(3) });
  fc.assert(
    fc.property(fc.array(entry, { maxLength: 12 }), value, (entries, wanted) => {
      const index = new TagIndex();
      for (const [n, each] of entries.entries()) {
        index.add(String(n), tokensOf(key, each.value, 4)[each.partition]!);
      }
      const expected = entries.flatMap((each, n) => (each.value === wanted ? [String(n)] : []));
      assert.deepEqual(index.find(tokensOf(key, wanted, 4)).toSorted(), expected.toSorted());
    }),
  );
});
