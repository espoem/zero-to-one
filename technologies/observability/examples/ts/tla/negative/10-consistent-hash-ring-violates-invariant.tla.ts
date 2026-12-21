// Seeded-bug spec: the mutant drops the wrap-around in getNode, so a lookup whose hash exceeds the largest ring token returns null and hashRingRoutesToKnownNode must be violated (exit 12).
// Bounds: nodes in {ingester-a, ingester-b}, lookup keys in {series-1, series-2, series-3}, at most 4 add/lookup actions.
// Unmodeled: token collisions, more than two ingesters, replication factor fan-out, ring membership changes during a lookup, and hash stability across runtimes.
// Implementation: technologies/observability/examples/ts/lib/observability-model.ts (ConsistentHashRing).
import { ConsistentHashRing } from './mutants/consistent-hash-ring-no-wrap-bug.ts';

type NodeName = 'ingester-a' | 'ingester-b';
type SeriesKey = 'series-1' | 'series-2' | 'series-3';
type RoutedNode = NodeName | null;

let ring = new ConsistentHashRing();
let hasA = false;
let hasB = false;
let lastKey: SeriesKey | null = null;
let lastNode: RoutedNode = null;
let lookupDone = false;
let lookupViolation = false;
let steps = 0;

export const addNode = (node: NodeName) => {
  if (steps >= 4) return;
  if (node === 'ingester-a' && hasA) return;
  if (node === 'ingester-b' && hasB) return;
  ring.addNode(node);
  if (node === 'ingester-a') hasA = true;
  if (node === 'ingester-b') hasB = true;
  steps += 1;
};

export const lookup = (key: SeriesKey) => {
  if (steps >= 4) return;
  if (!hasA && !hasB) return;
  const first = ring.getNode(key);
  const second = ring.getNode(key);
  if (first !== second) lookupViolation = true;
  lastKey = key;
  lastNode = first as RoutedNode;
  lookupDone = true;
  steps += 1;
};

// Invariant: [Module 10 §2.1](../../../../modules/10-distributed-tracing-tempo-and-mimir.md#21-consistent-hashing-and-replication-in-mimir-ingesters) — a lookup on a non-empty ring returns one of the added ingester nodes,
// and repeating the same lookup returns the same node.
export const hashRingRoutesToKnownNode = (): boolean => {
  if (lookupViolation) return false;
  if (!lookupDone) return hasA || hasB || lastKey === null;
  if (lastKey === null || lastNode === null) return false;
  if (lastNode === 'ingester-a') return hasA;
  if (lastNode === 'ingester-b') return hasB;
  return false;
};
