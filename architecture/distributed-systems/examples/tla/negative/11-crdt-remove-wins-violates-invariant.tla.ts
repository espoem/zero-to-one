// Seeded failure: mutant treats any tombstoned tag as removing the element, breaking Add-Wins convergence.
// Bounds: 2 replicas (s1, s2); element 'a'; tags in {'t1', 't2'}; initial shared add('a', 't1');
// concurrent remove on s1 and add('a', 't2') on s2; bidirectional merge.
// Unmodeled: >2 replicas, multi-element sets, and causal-stability tombstone garbage collection.
import { ORSet } from './mutants/11-crdts-remove-wins.ts';

let s1 = new ORSet<string>();
let s2 = new ORSet<string>();
let phase = 0;

export function seedShared(): void {
  if (phase !== 0) return;
  s1.add('a', 't1');
  s2.merge(s1);
  phase = 1;
}

export function concurrentRemoveAndAdd(): void {
  if (phase !== 1) return;
  s1.remove('a');
  s2.add('a', 't2');
  phase = 2;
}

export function mergeBothWays(): void {
  if (phase !== 2) return;
  s1.merge(s2);
  s2.merge(s1);
  phase = 3;
}

// Invariant: [Module 11 §3](../../../modules/11-conflict-free-replicated-data-types-crdts.md#3-canonical-crdt-implementations)
// Add-Wins OR-Set semantics: after s1 removes observed tag 't1' concurrently with s2 adding fresh
// tag 't2', bidirectional merge converges with 'a' present on both replicas.
export function orSetAddWinsConvergence(): boolean {
  if (phase < 3) return true;
  return s1.has('a') && s2.has('a');
}
