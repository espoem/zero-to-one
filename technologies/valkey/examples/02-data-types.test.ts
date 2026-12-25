import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { PathTree } from './lib/02-path-tree.ts';
import { RankedTree } from './lib/02-ranked-tree.ts';

type Entry = { score: number; member: string };
const byScoreThenMember = (a: Entry, b: Entry): number =>
  a.score - b.score || Buffer.compare(Buffer.from(a.member), Buffer.from(b.member));

test('equal scores are ordered by the bytes of the member', () => {
  const tree = new RankedTree(byScoreThenMember);
  for (const member of ['b', 'a', 'Z', 'player:9', 'player:10']) tree.insert({ score: 5, member });
  assert.deepEqual(
    Array.from({ length: tree.size }, (_, rank) => tree.at(rank)?.member),
    ['Z', 'a', 'b', 'player:10', 'player:9'],
  );
});

test('the tree gives the same positions as a sorted array', () => {
  const command = fc.record({ insert: fc.boolean(), item: fc.integer({ min: 0, max: 60 }) });
  fc.assert(
    fc.property(
      fc.integer({ min: 3, max: 6 }),
      fc.array(command, { maxLength: 300 }),
      (capacity, commands) => {
        const tree = new RankedTree<number>((a, b) => a - b, capacity);
        const expected = new Set<number>();
        for (const { insert, item } of commands) {
          if (insert) {
            assert.equal(tree.insert(item), !expected.has(item));
            expected.add(item);
          } else {
            assert.equal(tree.delete(item), expected.delete(item));
          }
        }
        const sorted = [...expected].sort((a, b) => a - b);
        assert.equal(tree.size, sorted.length);
        sorted.forEach((item, rank) => {
          assert.equal(tree.at(rank), item);
          assert.equal(tree.rankOf(item), rank);
        });
        assert.equal(tree.at(sorted.length), undefined);
        assert.equal(tree.rankOf(61), undefined);
      },
    ),
  );
});

test('a prefix is compared by bytes, not by path segments', () => {
  const routes = new PathTree<string>();
  routes.set('app', 'main');
  routes.set('app/api', 'api');
  assert.deepEqual(routes.longestPrefix('app/api/v1'), { path: 'app/api', value: 'api' });
  assert.deepEqual(routes.longestPrefix('apple'), { path: 'app', value: 'main' });
  assert.equal(routes.longestPrefix('ap'), undefined);
});

test('the tree finds the same prefixes as a search through all paths', () => {
  const path = fc.string({ unit: fc.constantFrom('a', 'b', '/'), maxLength: 6 });
  fc.assert(
    fc.property(fc.array(path), path, (paths, query) => {
      const tree = new PathTree<number>();
      paths.forEach((each, index) => tree.set(each, index));
      const expected = [...new Set(paths)]
        .filter((each) => query.startsWith(each))
        .sort((a, b) => b.length - a.length);
      assert.deepEqual(
        tree.prefixes(query).map(({ path: each }) => each),
        expected,
      );
    }),
  );
});
