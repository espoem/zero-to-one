// Seeded-bug negative spec (expected exit 12).
// Bounds: keys drawn from {'a', 'b', 'c'}; oldKeys and newKeys each hold distinct keys of length at most 3, built one key per action; one diff execution. Unmodeled: duplicate keys (undefined behaviour in React), unkeyed children, element type changes, host DOM placement order, and lists longer than 3.
// Implementation: technologies/react/examples/lib/02-keyed-diff.ts (reconcileKeyed, lisLength).
import {
  lisLength,
  reconcileKeyed,
  type DiffResult,
} from './mutants/02-keyed-diff-drops-move-ops-bug.ts';

type Key = 'a' | 'b' | 'c';

let oldKeys: Key[] = [];
let newKeys: Key[] = [];
let result: DiffResult = { ops: [], stayed: [] };
let diffed = false;

const contains = (keys: readonly Key[], key: Key): boolean => {
  for (const k of keys) if (k === key) return true;
  return false;
};

const oldIndexOf = (key: string): number => {
  let index = 0;
  for (const k of oldKeys) {
    if (k === key) return index;
    index += 1;
  }
  return -1;
};

export const appendOld = (key: Key) => {
  if (diffed || oldKeys.length >= 3 || contains(oldKeys, key)) return;
  oldKeys = [...oldKeys, key];
};

export const appendNew = (key: Key) => {
  if (diffed || newKeys.length >= 3 || contains(newKeys, key)) return;
  newKeys = [...newKeys, key];
};

export const runDiff = () => {
  if (diffed) return;
  result = reconcileKeyed(oldKeys, newKeys);
  diffed = true;
};

// Invariant: [Module 02 §4.3](../../../modules/02-fiber-reconciler-and-commit.md#43-arrays-the-two-pass-algorithm) — keys left in place (stayed) have strictly increasing old indices, so the existing DOM order is already the new relative order.
export const stayedKeepRelativeOrder = (): boolean => {
  if (!diffed) return true;
  let previous = -1;
  for (const key of result.stayed) {
    const index = oldIndexOf(key);
    if (index <= previous) return false;
    previous = index;
  }
  return true;
};

// Invariant: [Module 02 §4.3](../../../modules/02-fiber-reconciler-and-commit.md#43-arrays-the-two-pass-algorithm) — stayed plus non-delete ops cover every new key exactly once at its new index, and every removed old key appears once as a delete.
export const opsPartitionKeys = (): boolean => {
  if (!diffed) return true;
  let nonDeletes = 0;
  for (const op of result.ops) if (op.kind !== 'delete') nonDeletes += 1;
  if (result.stayed.length + nonDeletes !== newKeys.length) return false;

  for (let j = 0; j < newKeys.length; j += 1) {
    const key = newKeys[j]!;
    let seen = 0;
    for (const k of result.stayed) if (k === key) seen += 1;
    for (const op of result.ops) {
      if (op.kind !== 'delete' && op.key === key) {
        if (op.index !== j) return false;
        seen += 1;
      }
    }
    if (seen !== 1) return false;
  }

  for (const key of oldKeys) {
    const keptInNew = contains(newKeys, key);
    let deletes = 0;
    for (const op of result.ops) {
      if (op.kind === 'delete' && op.key === key) deletes += 1;
    }
    if (deletes !== (keptInNew ? 0 : 1)) return false;
  }
  return true;
};

// Invariant: [Module 02 §4.3](../../../modules/02-fiber-reconciler-and-commit.md#43-arrays-the-two-pass-algorithm) — React's greedy heuristic performs at least |common keys| − LIS(old indices) moves, so it never beats the longest-increasing-subsequence lower bound.
export const movesAtLeastLisLowerBound = (): boolean => {
  if (!diffed) return true;
  let commonIndices: number[] = [];
  for (const key of newKeys) {
    const index = oldIndexOf(key);
    if (index !== -1) commonIndices = [...commonIndices, index];
  }
  let moves = 0;
  for (const op of result.ops) if (op.kind === 'move') moves += 1;
  return moves >= commonIndices.length - lisLength(commonIndices);
};
