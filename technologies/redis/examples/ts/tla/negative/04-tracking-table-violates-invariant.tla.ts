// Seeded-bug spec: the mutant tracking table ignores maxKeys, so trackingTableBoundAndInvalidation must fail (exit 12).
// Bounds: 3 keys {a,b,c}, tracking-table-max-keys 2, at most 5 actions per run. Unmodeled: flush-all null invalidations, NOLOOP/BCAST/OPTIN modes, multiple clients, and RESP transport.
// Implementation: technologies/redis/examples/ts/lib/nearcache.ts (TrackingServer).
import { TrackingServer } from './mutants/04-tracking-bug.ts';

let server = new TrackingServer(2);
let steps = 0;
let maxObserved = 0;
let writtenKeyRetained = false;

export const readKey = (key: 'a' | 'b' | 'c') => {
  if (steps >= 5) return;
  server.read(1, key);
  if (server.table.size > maxObserved) maxObserved = server.table.size;
  steps += 1;
};

export const writeKey = (key: 'a' | 'b' | 'c') => {
  if (steps >= 5) return;
  server.write(key, 'v', 2);
  if (server.table.has(key)) writtenKeyRetained = true;
  if (server.table.size > maxObserved) maxObserved = server.table.size;
  steps += 1;
};

// Invariant: [Module 04 §5](../../../../modules/04-caching-patterns.md#5-server-assisted-client-side-caching) — the tracking table never exceeds tracking-table-max-keys, and a write invalidates (removes) every tracking entry for the written key.
export const trackingTableBoundAndInvalidation = (): boolean =>
  maxObserved <= 2 && !writtenKeyRetained;
