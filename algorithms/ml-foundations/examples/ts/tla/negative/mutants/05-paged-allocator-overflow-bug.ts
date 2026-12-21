export interface PagedAllocatorState {
  capacity: number;
  refCounts: number[];
  tables: Record<string, number[]>;
}

export function createPagedAllocator(capacity: number): PagedAllocatorState {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new RangeError('capacity must be a positive integer');
  }
  return {
    capacity,
    // Seeded bug: one extra physical frame beyond the declared capacity.
    refCounts: Array.from({ length: capacity + 1 }, () => 0),
    tables: {},
  };
}

function findFreeFrame(refCounts: readonly number[]): number {
  for (let i = 0; i < refCounts.length; i += 1) {
    if (refCounts[i] === 0) return i;
  }
  return -1;
}

export function allocateBlock(state: PagedAllocatorState, seqId: string): PagedAllocatorState {
  const frame = findFreeFrame(state.refCounts);
  if (frame === -1) return state;
  const nextRefs = [...state.refCounts];
  nextRefs[frame] = 1;
  const prevTable = state.tables[seqId] ?? [];
  return {
    capacity: state.capacity,
    refCounts: nextRefs,
    tables: { ...state.tables, [seqId]: [...prevTable, frame] },
  };
}

export function forkSequence(
  state: PagedAllocatorState,
  srcId: string,
  dstId: string,
): PagedAllocatorState {
  if (srcId === dstId) return state;
  const srcTable = state.tables[srcId];
  if (!srcTable || srcTable.length === 0) return state;
  if (state.tables[dstId] !== undefined) return state;
  const nextRefs = [...state.refCounts];
  for (const frame of srcTable) {
    nextRefs[frame] = nextRefs[frame]! + 1;
  }
  return {
    capacity: state.capacity,
    refCounts: nextRefs,
    tables: { ...state.tables, [dstId]: [...srcTable] },
  };
}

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
  nextRefs[oldFrame] = nextRefs[oldFrame]! - 1;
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

export function freeSequence(state: PagedAllocatorState, seqId: string): PagedAllocatorState {
  const table = state.tables[seqId];
  if (!table) return state;
  const nextRefs = [...state.refCounts];
  for (const frame of table) {
    const next = nextRefs[frame]! - 1;
    if (next < 0) {
      throw new RangeError(`negative reference count for physical frame ${frame}`);
    }
    nextRefs[frame] = next;
  }
  const nextTables: Record<string, number[]> = {};
  for (const [id, entries] of Object.entries(state.tables)) {
    if (id !== seqId) nextTables[id] = entries;
  }
  return {
    capacity: state.capacity,
    refCounts: nextRefs,
    tables: nextTables,
  };
}

export function computeExpectedRefCounts(state: PagedAllocatorState): number[] {
  const counts = Array.from({ length: state.capacity }, () => 0);
  for (const table of Object.values(state.tables)) {
    for (const frame of table) {
      counts[frame] = (counts[frame] ?? 0) + 1;
    }
  }
  return counts;
}

export function isRefCountConserved(state: PagedAllocatorState): boolean {
  if (state.refCounts.length !== state.capacity) return false;
  const expected = computeExpectedRefCounts(state);
  for (let i = 0; i < state.capacity; i += 1) {
    if (state.refCounts[i] !== expected[i]) return false;
  }
  return true;
}
