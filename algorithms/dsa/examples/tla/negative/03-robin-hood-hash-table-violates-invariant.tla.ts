// Seeded-bug spec: delete empties the slot without backward shifting, so the early-exit lookup misses displaced keys, so lookupMatchesModel must be violated (exit 12).
// Bounds: initial capacity 2 (forces resize at the second insert), keys in {"k1", "k2", "k3"}, values in {1, 2},
// operations set and delete, at most 4 operations.
// Unmodeled: tables larger than 8 slots, adversarial hash collisions
// beyond what FNV-1a produces for these keys.
// Implementation: algorithms/dsa/examples/lib/03-hashing-and-hash-tables.ts (RobinHoodHashTable).
import { RobinHoodHashTable } from './mutants/robin-hood-delete-bug.ts';

let table = new RobinHoodHashTable<string, number>(2);
let model: Record<string, number | undefined> = { k1: undefined, k2: undefined, k3: undefined };
let steps = 0;

export const set = (key: 'k1' | 'k2' | 'k3', value: 1 | 2) => {
  if (steps >= 4) return;
  table.set(key, value);
  model = { ...model, [key]: value };
  steps += 1;
};

export const remove = (key: 'k1' | 'k2' | 'k3') => {
  if (steps >= 4) return;
  table.delete(key);
  model = { ...model, [key]: undefined };
  steps += 1;
};

// Invariant: [Module 03 §2.D](../../../modules/03-hashing-and-hash-tables.md#d-robin-hood-hashing) — insertion swaps by displacement and deletion shifts backward,
// so the early-exit lookup still finds every live key and size counts exactly the live keys.
export const lookupMatchesModel = (): boolean => {
  const live = ['k1', 'k2', 'k3'].filter((k) => model[k] !== undefined).length;
  return (
    table.size === live &&
    table.get('k1') === model.k1 &&
    table.get('k2') === model.k2 &&
    table.get('k3') === model.k3
  );
};
