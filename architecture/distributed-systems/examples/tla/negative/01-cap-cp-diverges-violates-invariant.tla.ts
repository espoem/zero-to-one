// Seeded failure: mutant omits the strict majority check in writeCP, allowing a minority partition to commit.
// Bounds: 3 nodes ('A', 'B', 'C'); partition IDs in {1, 2}; write values in {1, 2}; at most 3 steps.
// Unmodeled: AP writes, dynamic membership changes, message reordering, and crash recovery.
import { PartitionedKVStore } from './mutants/01-system-models-no-majority.ts';

let store = new PartitionedKVStore(['A', 'B', 'C']);
let steps = 0;
let lastCommittedVal = 0;
let committedNodes: string[] = [];

export function partitionNode(node: 'A' | 'B' | 'C', part: 1 | 2): void {
  if (steps >= 3) return;
  store.setPartition(node, part);
  steps += 1;
}

export function cpWrite(node: 'A' | 'B' | 'C', val: 1 | 2): void {
  if (steps >= 3) return;
  const ok = store.writeCP(node, val);
  if (ok) {
    lastCommittedVal = val;
    committedNodes = ['A', 'B', 'C'].filter((id) => store.read(id) === val);
  }
  steps += 1;
}

// Invariant: [Module 01 §5](../../../modules/01-system-models-and-impossibility.md#5-cap-theorem-formal-gilbert-lynch-statement-and-pacelc)
// Under CP mode, any accepted write reaches a strict majority (>= 2 of 3 nodes), and no single
// partition write ever commits diverging values across disjoint minority partitions.
export function cpMajorityWriteAgreement(): boolean {
  if (lastCommittedVal === 0) return true;
  if (committedNodes.length < 2) return false;
  const countHoldingLatest = (['A', 'B', 'C'] as const).filter(
    (id) => store.read(id) === lastCommittedVal,
  ).length;
  return countHoldingLatest >= 2;
}
