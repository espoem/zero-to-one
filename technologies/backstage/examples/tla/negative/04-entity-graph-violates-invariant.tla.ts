// Seeded-bug negative spec: counting references keeps a cycle without an origin (expected exit 12).
// Bounds: one provider, two entities, at most 5 steps. Unmodeled: several providers, the time between ingestion and processing, errors while an entity is read, and entities that a parent no longer emits.
// Implementation: technologies/backstage/examples/lib/entity-graph.ts (EntityGraph).
import { EntityGraph } from './mutants/entity-graph.ts';

const graph = new EntityGraph();
let steps = 0;

export const add = (entity: 'a' | 'b') => {
  if (steps >= 5) return;
  graph.emit('provider:x', entity);
  steps += 1;
};

export const emit = (parent: 'a' | 'b', child: 'a' | 'b') => {
  if (steps >= 5) return;
  graph.emit(parent, child);
  steps += 1;
};

export const remove = (entity: 'a' | 'b') => {
  if (steps >= 5) return;
  graph.remove('provider:x', entity);
  steps += 1;
};

// Invariant: [Module 04 §4](../../../modules/04-the-life-of-an-entity.md#4-removal) — without an entity from a provider, the catalog is empty.
export const everyEntityHasAnOrigin = (): boolean =>
  graph.entities.length === 0 || graph.edges.some((edge) => edge.source === 'provider:x');
