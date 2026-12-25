// Seeded-bug negative spec: a swap without a version check loses an append (expected exit 12).
// Bounds: one table with files 'a' and 'b'; an append of 'c', a compaction of 'a' and 'b', and an update that replaces 'a'; each commits at most once and may read again after a lost swap. Unmodeled: file contents, orphan files, snapshot expiry, partitions, and a catalog that answers late.
// Implementation: architecture/data-systems/examples/lib/table-format-commit.ts (TableCatalog, applyChange).
import {
  type FileChange,
  type TableVersion,
  TableCatalog,
  applyChange,
} from './mutants/table-format-commit-blind-swap.ts';

type Writer = 'append' | 'compact' | 'update';

const changes: Record<Writer, FileChange> = {
  append: { add: ['c'], remove: [] },
  compact: { add: ['ab'], remove: ['a', 'b'] },
  update: { add: ['a2'], remove: ['a'] },
};

let catalog = new TableCatalog();
catalog.swap(0, { version: 1, files: ['a', 'b'] });
let bases: Record<Writer, TableVersion | null> = { append: null, compact: null, update: null };
let done: Record<Writer, boolean> = { append: false, compact: false, update: false };

export const read = (writer: Writer) => {
  if (!done[writer] && bases[writer] === null) bases[writer] = catalog.load();
};

export const commit = (writer: Writer) => {
  const base = bases[writer];
  if (base === null) return;
  bases[writer] = null;
  const next = applyChange(base, changes[writer]);
  if (next !== null && catalog.swap(base.version, next)) done[writer] = true;
};

// Invariant: [Module 13 §4](../../../modules/13-analytical-modelling-table-formats-and-dbt.md#4-table-formats) — a file whose append was acknowledged stays in the table.
export const acknowledgedAppendStays = (): boolean =>
  !done.append || catalog.load().files.includes('c');
