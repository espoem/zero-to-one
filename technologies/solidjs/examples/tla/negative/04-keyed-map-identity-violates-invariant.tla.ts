// Seeded-bug negative spec (expected exit 12).
// Bounds: keys drawn from {'a', 'b', 'c'}; 6 fixed list snapshots; at most 4 updates; unique keys per list.
// Unmodeled: duplicate keys, DOM node moves, row callback throws and strong abort, owner cleanup side effects.
// Implementation: technologies/solidjs/examples/lib/04-keyed-list.ts (KeyedList).
import { KeyedList } from './mutants/04-keyed-list-recreate.ts';

const list = new KeyedList();
let steps = 0;
let expectedKeys: string[] = [];
let identityMismatch = false;

const snapshot = (which: 'a' | 'ab' | 'ba' | 'abc' | 'bca' | 'cab'): string[] => {
  if (which === 'a') return ['a'];
  if (which === 'ab') return ['a', 'b'];
  if (which === 'ba') return ['b', 'a'];
  if (which === 'abc') return ['a', 'b', 'c'];
  if (which === 'bca') return ['b', 'c', 'a'];
  return ['c', 'a', 'b'];
};

export const applyUpdate = (which: 'a' | 'ab' | 'ba' | 'abc' | 'bca' | 'cab') => {
  if (steps >= 4) return;
  const nextKeys = snapshot(which);
  const previousRows: { key: string; rowId: number }[] = [];
  for (const row of list.rows) previousRows.push({ key: row.key, rowId: row.rowId });
  const maxRowIdBefore = list.nextRowId - 1;
  list.update(nextKeys);
  for (const row of list.rows) {
    for (const previous of previousRows) {
      if (previous.key === row.key && row.rowId !== previous.rowId) identityMismatch = true;
      if (previous.key !== row.key && previous.rowId === row.rowId) identityMismatch = true;
    }
    if (row.rowId > maxRowIdBefore && previousRows.length > 0) {
      let wasPresent = false;
      for (const previous of previousRows) if (previous.key === row.key) wasPresent = true;
      if (wasPresent) identityMismatch = true;
    }
  }
  expectedKeys = nextKeys;
  steps += 1;
};

// Invariant: [Module 04 §2.1](../../../modules/04-control-flow-and-composition.md#21-how-keyed-mapping-works) — live rows match the last key list in order, carry correct indexes, and surviving keys keep their row identity.
export const keyedRowsMatchList = (): boolean => {
  if (identityMismatch) return false;
  if (list.rows.length !== expectedKeys.length) return false;
  const seen: number[] = [];
  for (let i = 0; i < list.rows.length; i += 1) {
    const row = list.rows[i]!;
    if (row.key !== expectedKeys[i]) return false;
    if (row.index !== i) return false;
    if (!row.alive) return false;
    if (seen.includes(row.rowId)) return false;
    seen.push(row.rowId);
  }
  return true;
};
