import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { BloomFilter } from './lib/08-bloom-filter.ts';
import { fuse } from './lib/08-rank-fusion.ts';

const names = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}-${i}`);

test('a Bloom filter never forgets an added item', () => {
  fc.assert(
    fc.property(
      fc.array(fc.string(), { maxLength: 50 }),
      fc.integer({ min: 1, max: 200 }),
      (items, bits) => {
        const filter = new BloomFilter(bits, 3);
        for (const item of items) filter.add(item);
        assert.ok(items.every((item) => filter.mayContain(item)));
      },
    ),
  );
});

test('a filter for 1 % errors needs less than 10 bits per item', () => {
  const filter = BloomFilter.sizedFor(10_000, 0.01);
  assert.deepEqual(filter.size, { bits: 95_851, hashes: 7 });
  for (const item of names('in', 10_000)) filter.add(item);
  const wrong = names('out', 10_000).filter((item) => filter.mayContain(item)).length;
  assert.ok(wrong > 50 && wrong < 150, `${wrong} of 10,000`);
});

test('a filter with too many items says yes to almost everything', () => {
  const filter = BloomFilter.sizedFor(1000, 0.01);
  for (const item of names('in', 10_000)) filter.add(item);
  const wrong = names('out', 1000).filter((item) => filter.mayContain(item)).length;
  assert.ok(wrong > 990, `${wrong} of 1,000`);
});

test('a document in both lists beats the winner of one list', () => {
  const words = ['a', 'both', 'c'];
  const vectors = ['x', 'both', 'z'];
  const [first, second] = fuse([words, vectors]);
  assert.equal(first?.key, 'both');
  assert.equal(first?.score, 2 / 62);
  assert.equal(second?.score, 1 / 61);
});

test('fusion depends on the ranks only, and on the window', () => {
  assert.deepEqual(fuse([['a', 'b']], { constant: 0 }), [
    { key: 'a', score: 1 },
    { key: 'b', score: 1 / 2 },
  ]);
  const outside = fuse([names('w', 30), ['w-25']], { window: 20 });
  assert.equal(outside.find(({ key }) => key === 'w-25')?.score, 1 / 61);
});
