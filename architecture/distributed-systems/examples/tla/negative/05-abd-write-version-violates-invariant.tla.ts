// Seeded-bug spec: a write does not increase the version, so a read returns an old value (exit 12).
// Bounds: 3 replicas, any majority of two for each phase, at most 3 complete writes of the values 1 to 3 by one writer and at most 2 reads, one after another.
// Unmodeled: operations that overlap, a write that stops halfway (see 05-abd-register), several writers, and crashes of replicas.
import { AbdRegister } from './mutants/05-abd-local-version.ts';

type Majority = 0 | 1 | 2;
const members = [
  [0, 1],
  [0, 2],
  [1, 2],
];

let register = new AbdRegister(3);
let written = 0;
let reads = 0;
let staleRead = false;

export function write(quorum: Majority): void {
  if (written >= 3) return;
  written += 1;
  register.write(written, members[quorum]!);
}

export function read(quorum: Majority, repair: Majority): void {
  if (reads >= 2) return;
  reads += 1;
  if (register.readWithRepair(members[quorum]!, members[repair]!) !== written) staleRead = true;
}

// Invariant: [Module 05 §3](../../../modules/05-replication-protocols-and-quorums.md#3-quorum-systems-and-the-abd-protocol)
// A read that starts after a complete write returns the value of the last write, whichever majorities both use.
export function readReturnsTheLastWrite(): boolean {
  return !staleRead;
}
