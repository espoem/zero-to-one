import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { findRoute, type Found, type Route, type Router } from './lib/02-route-tree.ts';

const pattern = (maxLength: number) => fc.array(fc.constantFrom('a', 'b', '{id}'), { maxLength });
const method = fc.constantFrom('GET', 'PUT');
const route = fc.record({ method, path: pattern(2) });
const inner = fc.record({ prefix: pattern(1), children: fc.array(route, { maxLength: 4 }) });
const tree: fc.Arbitrary<Router> = fc.record({
  prefix: fc.constant([]),
  children: fc.array(fc.oneof(route, inner), { maxLength: 5 }),
});

/** All routes with their complete paths, in the order of the code. */
function flatten(router: Router): Route[] {
  return router.children.flatMap((child) => {
    const routes = 'children' in child ? flatten(child) : [child];
    return routes.map((one) => ({ ...one, path: [...router.prefix, ...one.path] }));
  });
}

function searchList(routes: Route[], wanted: string, path: string[]): Found {
  const same = routes.filter(
    (one) =>
      one.path.length === path.length &&
      one.path.every((part, index) => part === '{id}' || part === path[index]),
  );
  const full = same.find((one) => one.method === wanted);
  if (full) return { route: full, status: 200 };
  return same[0] && { route: same[0], status: 405 };
}

test('the search in the tree gives the same answer as a search in the flat list', () => {
  fc.assert(
    fc.property(
      tree,
      method,
      fc.array(fc.constantFrom('a', 'b', 'c'), { maxLength: 3 }),
      (router, wanted, path) => {
        const found = findRoute(router, wanted, path);
        const expected = searchList(flatten(router), wanted, path);
        assert.equal(found?.status, expected?.status);
        assert.equal(found?.route.method, expected?.route.method);
        const own = found?.route.path ?? [];
        assert.deepEqual(
          own,
          expected?.route.path.slice(expected.route.path.length - own.length) ?? [],
        );
      },
    ),
    { numRuns: 3000 },
  );
});

test('a fixed path behind a parameter is never reached', () => {
  const byId: Route = { method: 'GET', path: ['documents', '{id}'] };
  const latest: Route = { method: 'GET', path: ['documents', 'latest'] };
  const find = (children: Route[]) =>
    findRoute({ prefix: [], children }, 'GET', ['documents', 'latest'])?.route;
  assert.equal(find([byId, latest]), byId);
  assert.equal(find([latest, byId]), latest);
});
