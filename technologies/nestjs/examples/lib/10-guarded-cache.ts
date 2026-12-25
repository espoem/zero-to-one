/** One key of a cache. */
export interface Slot {
  value: number | undefined;
  loading: boolean;
  /** Grows with each invalidation. A value that was read before does not go into the cache. */
  version: number;
}

export const emptySlot: Slot = { value: undefined, loading: false, version: 1 };

/** `load` means: you read the database. Keep `slot.version` for `store`. */
export function look(slot: Slot): { slot: Slot; answer: 'hit' | 'wait' | 'load' } {
  if (slot.value !== undefined) return { slot, answer: 'hit' };
  if (slot.loading) return { slot, answer: 'wait' };
  return { slot: { ...slot, loading: true }, answer: 'load' };
}

/** The end of a load. After an error, `value` is `undefined`, and somebody else may try. */
export function store(slot: Slot, version: number, value: number | undefined): Slot {
  if (version !== slot.version) return slot;
  return { ...slot, value, loading: false };
}

/** Call it after each change of the database. */
export function invalidate(slot: Slot): Slot {
  return { value: undefined, loading: false, version: slot.version + 1 };
}
