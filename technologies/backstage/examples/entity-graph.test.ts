import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EntityGraph } from './lib/entity-graph.ts';

test('an entity stays until its last provider removes it', () => {
  const graph = new EntityGraph();
  graph.emit('provider:a', 'shop');
  graph.emit('provider:b', 'shop');
  graph.remove('provider:a', 'shop');
  assert.deepEqual(graph.entities, ['shop']);
  graph.remove('provider:b', 'shop');
  assert.deepEqual(graph.entities, []);
});

test('an entity that is not in the catalog cannot emit another one', () => {
  const graph = new EntityGraph();
  graph.emit('unknown', 'shop');
  assert.deepEqual(graph.entities, []);
});
