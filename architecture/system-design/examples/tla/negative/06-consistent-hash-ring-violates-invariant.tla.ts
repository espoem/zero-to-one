// Seeded-bug spec: mutant violates hashRingReturnsMember with a seeded bug, so exit 12 is expected.
// Bounds: vnodes 2, initial node 'n1', optional node 'n2', lookups on keys k|q, at most 4 steps.
// Unmodeled: many nodes, vnode counts >2, hash collision tie-breaks, and concurrent rebuilds.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (ConsistentHashRing).
import { ConsistentHashRing } from './mutants/consistent-hash-ring-bug.ts';

const ring = new ConsistentHashRing(2, ['n1']);
let hasN1 = true;
let hasN2 = false;
let steps = 0;
let didLookup = false;
let lastNode = '';
let violation = false;

export const addNode = (node: 'n1' | 'n2') => {
  if (steps >= 4) return;
  ring.addNode(node);
  didLookup = false;
  if (node === 'n1') hasN1 = true;
  else hasN2 = true;
  steps += 1;
};

export const removeNode = (node: 'n1' | 'n2') => {
  if (steps >= 4) return;
  ring.removeNode(node);
  didLookup = false;
  if (node === 'n1') hasN1 = false;
  else hasN2 = false;
  steps += 1;
};

export const lookup = (key: 'k' | 'q') => {
  if (steps >= 4) return;
  if (!hasN1 && !hasN2) return;
  lastNode = ring.getNode(key);
  didLookup = true;
  if (lastNode === 'n1' ? !hasN1 : !hasN2) violation = true;
  steps += 1;
};

// Invariant: [Module 06 §2.2](../../../modules/06-scaling-reads-writes-and-partitioning.md#22-consistent-hashing-moves-only-kn-keys)
// Every ring lookup returns a currently member node and never a removed node.
export const hashRingReturnsMember = (): boolean => {
  if (violation) return false;
  if (!didLookup) return true;
  return lastNode === 'n1' ? hasN1 : lastNode === 'n2' ? hasN2 : false;
};
