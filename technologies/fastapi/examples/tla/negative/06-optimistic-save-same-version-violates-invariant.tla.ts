// Seeded-bug spec: the mutant differs in that the version stays the same after a change (exit 12).
// Bounds: two clients; at most three confirmed changes and six reads. Unmodeled: the number of attempts, a client that never writes.
// Implementation: technologies/fastapi/examples/lib/06-optimistic-save.ts (save). The value counts the changes that it contains.
import { save, type Row } from './mutants/06-optimistic-save-same-version.ts';

let stored: Row<number> = { version: 1, value: 0 };
let seen: Record<string, Row<number> | 'none'> = { a: 'none', b: 'none' };
let confirmed = 0;
let reads = 0;

export const read = (client: 'a' | 'b') => {
  if (reads === 6) return;
  reads += 1;
  seen = { ...seen, [client]: stored };
};

export const write = (client: 'a' | 'b') => {
  const old = seen[client];
  if (old === undefined || old === 'none' || confirmed === 3) return;
  const result = save(stored, old, old.value + 1);
  seen = { ...seen, [client]: 'none' };
  if (result === 'conflict') return;
  stored = result;
  confirmed += 1;
};

// Invariant: [Module 06 §5](../../../modules/06-sqlalchemy-sessions-and-migrations.md#5-two-people-change-one-row) — the stored value contains every confirmed change.
export const noChangeIsLost = (): boolean => stored.value === confirmed;
