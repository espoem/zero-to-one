import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { RouteTree } from './lib/02-route-tree.ts';

const word = fc.constantFrom('a', 'b', 'c');
const pattern = fc
  .tuple(fc.array(fc.oneof(word, fc.constant(':id')), { maxLength: 3 }), fc.boolean())
  .map(([parts, open]) => `/${[...parts, ...(open ? ['*'] : [])].join('/')}`);

const parts = (path: string): string[] => path.split('/').filter(Boolean);
const rank = (segment: string): number => (segment === '*' ? 2 : segment === ':id' ? 1 : 0);

/** The slow way: try every pattern and keep the most specific one that fits. */
function search(patterns: readonly string[], path: string): string | undefined {
  const wanted = parts(path);
  return patterns
    .filter((candidate) => {
      const own = parts(candidate);
      const open = own.at(-1) === '*';
      if (open ? wanted.length < own.length : wanted.length !== own.length) return false;
      return own.every((segment, i) => rank(segment) > 0 || segment === wanted[i]);
    })
    .sort((left, right) => {
      const [l, r] = [parts(left), parts(right)];
      const at = l.findIndex((segment, i) => segment !== r[i]);
      return at < 0 ? 0 : rank(l[at] ?? '*') - rank(r[at] ?? '*');
    })[0];
}

test('the tree finds the same route as a search through all patterns', () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(pattern, { maxLength: 8 }),
      fc.array(word, { maxLength: 4 }),
      (patterns, path) => {
        const tree = new RouteTree<string>();
        for (const item of patterns) tree.add(item, item);
        assert.equal(tree.find(path.join('/'))?.handler, search(patterns, path.join('/')));
      },
    ),
    { numRuns: 1000 },
  );
});

test('the order of the routes does not matter', () => {
  const tree = new RouteTree<string>();
  tree.add('/rooms/:id', 'one');
  tree.add('/rooms/free', 'free');
  assert.equal(tree.find('/rooms/free')?.handler, 'free');
  assert.deepEqual(tree.find('/rooms/blue'), { handler: 'one', params: { id: 'blue' } });
});

test('a fixed word that leads nowhere gives way to a parameter', () => {
  const tree = new RouteTree<string>();
  tree.add('/rooms/free/today', 'today');
  tree.add('/rooms/:id/bookings', 'bookings');
  assert.deepEqual(tree.find('/rooms/free/bookings'), {
    handler: 'bookings',
    params: { id: 'free' },
  });
});

test('routes that share a step keep their own parameter names', () => {
  const tree = new RouteTree<string>();
  tree.add('/rooms/:id', 'one');
  tree.add('/rooms/:room/times', 'times');
  tree.add('/rooms/:folder/*', 'files');
  assert.deepEqual(tree.find('/rooms/blue')?.params, { id: 'blue' });
  assert.deepEqual(tree.find('/rooms/blue/times')?.params, { room: 'blue' });
  assert.deepEqual(tree.find('/rooms/blue/a/b')?.params, { folder: 'blue', '*': 'a/b' });
});
