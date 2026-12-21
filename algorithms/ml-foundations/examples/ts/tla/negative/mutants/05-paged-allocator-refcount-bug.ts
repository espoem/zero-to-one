import type { PagedAllocatorState } from '../../../lib/05-paged-block-allocator.ts';
export {
  allocateBlock,
  createPagedAllocator,
  forkSequence,
  freeSequence,
  isRefCountConserved,
} from '../../../lib/05-paged-block-allocator.ts';

function findFreeFrame(refCounts: readonly number[]): number {
  for (let i = 0; i < refCounts.length; i += 1) {
    if (refCounts[i] === 0) return i;
  }
  return -1;
}

// Seeded bug: CoW forgets to decrement oldFrame's reference count, leaking a ref and violating refCountConservation.
export function writeLastBlock(
  state: PagedAllocatorState,
  seqId: string,
): { state: PagedAllocatorState; copied: boolean; exclusive: boolean } {
  const table = state.tables[seqId];
  if (!table || table.length === 0) {
    return { state, copied: false, exclusive: false };
  }
  const lastIdx = table.length - 1;
  const oldFrame = table[lastIdx]!;
  if (state.refCounts[oldFrame]! <= 1) {
    return { state, copied: false, exclusive: state.refCounts[oldFrame] === 1 };
  }
  const newFrame = findFreeFrame(state.refCounts);
  if (newFrame === -1) {
    return { state, copied: false, exclusive: false };
  }
  const nextRefs = [...state.refCounts];
  nextRefs[newFrame] = 1;
  const nextTable = [...table];
  nextTable[lastIdx] = newFrame;
  return {
    state: {
      capacity: state.capacity,
      refCounts: nextRefs,
      tables: { ...state.tables, [seqId]: nextTable },
    },
    copied: true,
    exclusive: true,
  };
}
