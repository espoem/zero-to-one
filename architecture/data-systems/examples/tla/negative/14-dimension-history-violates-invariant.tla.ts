// Seeded-bug negative spec: the old version stays open, so two versions overlap (expected exit 12).
// Bounds: values 'a' and 'b', change times 1 to 3, at most 3 changes in any order. Unmodeled: several keys, attributes that change at different times, deleted members, and concurrent loads.
// Implementation: architecture/data-systems/examples/lib/dimension-history.ts (recordChange).
import { type DimensionVersion, recordChange } from './mutants/dimension-history.ts';

let history: readonly DimensionVersion[] = [];
let steps = 0;

export const change = (value: 'a' | 'b', at: 1 | 2 | 3) => {
  if (steps >= 3) return;
  history = recordChange(history, value, at);
  steps += 1;
};

// Invariant: [Module 13 §2](../../../modules/13-analytical-modelling-table-formats-and-dbt.md#2-history-of-a-dimension) — each version ends exactly where the next one starts, and only the last one is open.
export const versionsHaveNoGapOrOverlap = (): boolean =>
  history.every((version, index) => {
    const next = history[index + 1];
    if (next === undefined) return version.validTo === null;
    return version.validTo === next.validFrom && version.validFrom < next.validFrom;
  });
