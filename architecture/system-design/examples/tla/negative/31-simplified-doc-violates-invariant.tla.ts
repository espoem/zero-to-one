// Seeded-bug spec: mutant violates simplifiedDocRejectsCycles with a seeded bug, so exit 12 is expected.
// Bounds: three objects a,b,c, parent target a|b|c, at most 4 set-parent actions.
// Unmodeled: concurrent arrival order of remote ops, fractional index strings, property deletion, and multi-server convergence.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (SimplifiedDoc).
import { SimplifiedDoc } from './mutants/simplified-doc-bug.ts';

const doc = new SimplifiedDoc();
let steps = 0;
let pa: 'none' | 'a' | 'b' | 'c' = 'none';
let pb: 'none' | 'a' | 'b' | 'c' = 'none';
let pc: 'none' | 'a' | 'b' | 'c' = 'none';
let violation = false;

const parentOfShadow = (id: 'a' | 'b' | 'c'): 'none' | 'a' | 'b' | 'c' => {
  if (id === 'a') return pa;
  if (id === 'b') return pb;
  return pc;
};

const shadowParent = (id: 'a' | 'b' | 'c'): 'none' | 'a' | 'b' | 'c' => parentOfShadow(id);

const wouldCreateCycle = (child: 'a' | 'b' | 'c', parent: 'a' | 'b' | 'c'): boolean => {
  let cursor: 'none' | 'a' | 'b' | 'c' = parent;
  let guard = 0;
  while (cursor !== 'none' && guard < 4) {
    if (cursor === child) return true;
    cursor = shadowParent(cursor);
    guard += 1;
  }
  return false;
};

export const trySetParent = (child: 'a' | 'b' | 'c', parent: 'a' | 'b' | 'c') => {
  if (steps >= 4) return;
  const rejectedExpected = wouldCreateCycle(child, parent);
  const accepted = doc.trySetParent(child, parent);
  if (accepted === rejectedExpected) violation = true;
  if (accepted) {
    if (child === 'a') pa = parent;
    else if (child === 'b') pb = parent;
    else pc = parent;
    if (doc.parentOf(child) !== parent) violation = true;
  }
  steps += 1;
};

// Invariant: [Module 31 §7](../../../modules/31-canonical-designs-v-production-deltas.md#7-production-delta-figma-multiplayer-vs-google-docs-editing)
// trySetParent rejects self-parenting and ancestor cycles, leaving the parent pointers acyclic and unchanged on rejection.
export const simplifiedDocRejectsCycles = (): boolean => !violation;
