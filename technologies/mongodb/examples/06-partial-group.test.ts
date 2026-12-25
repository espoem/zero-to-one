import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { average, groupPart, mergeGroups } from './lib/06-partial-group.ts';

test('the average of averages is wrong, the merged sum and count are right', () => {
  const large = groupPart([
    ['Brno', 10],
    ['Brno', 10],
    ['Brno', 10],
  ]);
  const small = groupPart([['Brno', 50]]);
  const [first, second] = [large, small].map((part) => average(part.get('Brno')!));
  assert.equal((first! + second!) / 2, 30);
  assert.equal(average(mergeGroups([large, small]).get('Brno')!), 20);
});

test('a group that exists on one shard only is kept', () => {
  const merged = mergeGroups([groupPart([['Brno', 1]]), groupPart([['Praha', 2]])]);
  assert.deepEqual([...merged.keys()], ['Brno', 'Praha']);
});

test('any split into shards gives the result of one server', () => {
  const row = fc.tuple(fc.constantFrom('a', 'b', 'c'), fc.integer({ min: -100, max: 100 }));
  fc.assert(
    fc.property(fc.array(fc.array(row), { maxLength: 5 }), (shards) => {
      const merged = mergeGroups(shards.map(groupPart));
      assert.deepEqual(new Map(merged), new Map(groupPart(shards.flat())));
    }),
  );
});
