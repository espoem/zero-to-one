// Expected failure: exit 12 (violates thrashingMatchesWriteRuns because the mutant never clears pendingWrite after a read).
// Bounds: operation sequences of length 0..3 over {read, write}; at most 3 record steps.
// Unmodeled: multi-element read/write interleavings, real browser layout costs, and style writes that do not dirty layout.
// Implementation: languages/css/examples/lib/13-pipeline-analyzer.ts (PipelineAnalyzer.detectLayoutThrashing).
import { PipelineAnalyzer } from './mutants/13-pipeline-analyzer.ts';

let ops: Array<'read' | 'write'> = [];
let thrashCount = 0;
let steps = 0;

export const record = (op: 'read' | 'write') => {
  if (steps >= 3) return;
  ops = [...ops, op];
  thrashCount = PipelineAnalyzer.detectLayoutThrashing(ops);
  steps += 1;
};

// Invariant: [Module 13 §3](../../../modules/13-rendering-pipeline-and-performance.md#3-layout-thrashing-forced-synchronous-layout) — each read after one or more writes counts as one forced synchronous layout; a read clears the pending-write flag so batched reads before writes count zero.
export const thrashingMatchesWriteRuns = (): boolean => {
  let expected = 0;
  let pendingWrite = false;
  for (const op of ops) {
    if (op === 'write') {
      pendingWrite = true;
    } else if (op === 'read' && pendingWrite) {
      expected += 1;
      pendingWrite = false;
    }
  }
  if (thrashCount !== expected) return false;
  if (thrashCount < 0 || thrashCount > steps) return false;
  let sawWrite = false;
  let sawReadAfterWrite = false;
  for (const op of ops) {
    if (op === 'write') sawWrite = true;
    else if (sawWrite) sawReadAfterWrite = true;
  }
  if (!sawReadAfterWrite && thrashCount !== 0) return false;
  return true;
};
