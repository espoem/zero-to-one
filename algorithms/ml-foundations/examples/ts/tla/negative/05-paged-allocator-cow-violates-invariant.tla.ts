// Seeded-bug spec: writeLastBlock skips CoW and claims exclusivity on a shared frame, violating cowExclusiveOnWrite (exit 12).
// Bounds: capacity=3 physical frames, 2 sequence IDs ('a' | 'b'), at most 2 blocks per sequence, steps <= 4.
// Unmodeled: KV tensor payloads, token positions inside blocks, variable block sizes, preemption swap-out.
// Implementation: algorithms/ml-foundations/examples/ts/lib/05-paged-block-allocator.ts.
// Invariants mirror modules/05-kv-cache-compression-and-inference-math.md#26-method-6-pagedattention-vllm--kwon-et-al-2023-arxiv230906180.
import {
  allocateBlock,
  createPagedAllocator,
  forkSequence,
  freeSequence,
  isRefCountConserved,
} from '../../lib/05-paged-block-allocator.ts';
import { writeLastBlock } from './mutants/05-paged-allocator-cow-alias-bug.ts';

let state = createPagedAllocator(3);
let steps = 0;
let lastWriteExclusive = true;

export const allocate = (seq: 'a' | 'b') => {
  if (steps >= 4) return;
  const current = state.tables[seq];
  if (current !== undefined && current.length >= 2) return;
  state = allocateBlock(state, seq);
  steps += 1;
};

export const fork = (src: 'a' | 'b', dst: 'a' | 'b') => {
  if (steps >= 4 || src === dst) return;
  const srcTable = state.tables[src];
  if (srcTable === undefined || srcTable.length === 0) return;
  if (state.tables[dst] !== undefined) return;
  state = forkSequence(state, src, dst);
  steps += 1;
};

export const cowWrite = (seq: 'a' | 'b') => {
  if (steps >= 4) return;
  const table = state.tables[seq];
  if (table === undefined || table.length === 0) return;
  const res = writeLastBlock(state, seq);
  state = res.state;
  const nextTable = state.tables[seq];
  if (res.exclusive && nextTable !== undefined && nextTable.length > 0) {
    const lastFrame = nextTable[nextTable.length - 1]!;
    if (state.refCounts[lastFrame] !== 1) {
      lastWriteExclusive = false;
    }
  }
  steps += 1;
};

export const free = (seq: 'a' | 'b') => {
  if (steps >= 4) return;
  if (state.tables[seq] === undefined) return;
  state = freeSequence(state, seq);
  steps += 1;
};

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#26-method-6-pagedattention-vllm--kwon-et-al-2023-arxiv230906180)
export const refCountConservation = (): boolean => isRefCountConserved(state);

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#26-method-6-pagedattention-vllm--kwon-et-al-2023-arxiv230906180)
export const boundedPoolUsage = (): boolean => {
  let used = 0;
  for (const ref of state.refCounts) {
    if (ref < 0 || ref > 2) return false;
    if (ref > 0) used += 1;
  }
  return used <= state.capacity;
};

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#26-method-6-pagedattention-vllm--kwon-et-al-2023-arxiv230906180)
export const cowExclusiveOnWrite = (): boolean => lastWriteExclusive;

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#26-method-6-pagedattention-vllm--kwon-et-al-2023-arxiv230906180)
export const noLeaksWhenEmpty = (): boolean => {
  if (Object.keys(state.tables).length > 0) return true;
  for (const ref of state.refCounts) {
    if (ref !== 0) return false;
  }
  return true;
};
