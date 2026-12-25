import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { pruneOnDelete, type Edge } from './lib/prune-on-delete.ts';

const edge = (source: string, target: string): Edge => ({ source, target });

test('removing a location removes everything that only came from it', () => {
  const edges = [edge('provider:a', 'location'), edge('location', 'shop'), edge('location', 'api')];
  assert.deepEqual(pruneOnDelete(edges, 'provider:a', 'location'), ['api', 'location', 'shop']);
});

test('an entity with a second way to a provider stays', () => {
  const edges = [
    edge('provider:a', 'one'),
    edge('one', 'shared'),
    edge('provider:b', 'two'),
    edge('two', 'shared'),
  ];
  assert.deepEqual(pruneOnDelete(edges, 'provider:a', 'one'), ['one']);
});

test('two entities that emit each other do not keep themselves alive', () => {
  const edges = [edge('provider:a', 'one'), edge('one', 'two'), edge('two', 'one')];
  assert.deepEqual(pruneOnDelete(edges, 'provider:a', 'one'), ['one', 'two']);
});

test('a provider cannot remove what another one has added', () => {
  assert.deepEqual(pruneOnDelete([edge('provider:b', 'one')], 'provider:a', 'one'), []);
});

/** Marks entities as alive again and again until nothing changes. */
function alive(edges: readonly Edge[]): Set<string> {
  const names = new Set<string>();
  for (let pass = 0; pass <= edges.length; pass += 1) {
    for (const { source, target } of edges) {
      if (source.startsWith('provider:') || names.has(source)) names.add(target);
    }
  }
  return names;
}

test('exactly the entities without a way from a provider are removed', () => {
  const name = fc.constantFrom('a', 'b', 'c', 'd');
  const source = fc.oneof(name, fc.constantFrom('provider:x', 'provider:y'));
  const edges = fc.array(fc.record({ source, target: name }), { maxLength: 12 });
  fc.assert(
    fc.property(edges, name, (graph, removed) => {
      const rest = graph.filter((item) => item.source !== 'provider:x' || item.target !== removed);
      const before = alive(graph);
      const after = alive(rest);
      const gone = pruneOnDelete(graph, 'provider:x', removed);
      const lost = [...before].filter((item) => !after.has(item)).toSorted();
      assert.deepEqual(
        gone.filter((item) => before.has(item)),
        lost,
      );
    }),
  );
});
