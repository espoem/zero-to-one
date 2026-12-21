// Seeded-bug spec: the mutant accepts writes past quota without setting NOSPACE, so quotaRejectsWritesAndKeepsReads must fail (exit 12).
// Bounds: quota 8 bytes; keys in {a, b}; write values in {xxxxx, yyyyy, z}; at most 4 put/read/defrag actions.
// Unmodeled: real bbolt pages, compaction, revision history, concurrent clients, and multi-key transactions.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (EtcdMvccEngine).
import { EtcdMvccEngine } from './mutants/etcd-quota-bug.ts';

let engine = new EtcdMvccEngine(8);
let storedA: 'none' | 'xxxxx' | 'yyyyy' | 'z' = 'none';
let rejected = false;
let alarmSeen = false;
let readVanished = false;
let overQuotaAccepted = false;
let steps: 0 | 1 | 2 | 3 | 4 = 0;

export const put = (key: 'a' | 'b', value: 'xxxxx' | 'yyyyy' | 'z') => {
  if (steps >= 4) return;
  try {
    engine.put(key, value);
    if (key === 'a') storedA = value;
    if (engine.currentSizeBytes >= engine.quotaBytes) overQuotaAccepted = true;
  } catch {
    rejected = true;
    if (engine.alarmNoSpace) alarmSeen = true;
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const readA = () => {
  if (steps >= 4) return;
  const got = engine.get('a');
  if (storedA === 'none') {
    if (got !== undefined) readVanished = true;
  } else if (got !== storedA) {
    readVanished = true;
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const defrag = () => {
  if (steps >= 4) return;
  engine.defrag();
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 02 §5.3](../../../../modules/02-control-plane-internals.md#53-compaction-defragmentation-and-db-quota)
// Over-quota writes are rejected with an alarm instead of being accepted, and every acknowledged key remains readable until the process ends.
export const quotaRejectsWritesAndKeepsReads = (): boolean => {
  if (overQuotaAccepted) return false;
  if (rejected && !alarmSeen) return false;
  if (readVanished) return false;
  if (storedA !== 'none' && engine.get('a') !== storedA) return false;
  return true;
};
