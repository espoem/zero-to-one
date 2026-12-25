// Bounds: 2 devices ('a', 'b'), 1 note that both edit, at most 2 changes per device, at most 11 actions per run.
// Unmodeled: HTTP, SQLite transactions, a copied device file, and a server that is restored from a backup.
// Implementation: technologies/sqlite/examples/ts/tla/negative/mutants/11-sync-log-overwrite-bug.ts (seeded bug).
// A lost response needs no action of its own: a change stays pending until the log returns it, so `send` can repeat.
import { Replica, SyncLog } from './mutants/11-sync-log-overwrite-bug.ts';

type Device = 'a' | 'b';

let server = new SyncLog();
let devices = { a: new Replica('a'), b: new Replica('b') };
let steps = 0;

const free = (): boolean => steps < 11;

export const write = (device: Device, text: 'new' | 'delete') => {
  const replica = devices[device];
  if (!free() || replica.last >= 2) return;
  replica.write('x', text === 'new' ? `${device}${replica.last + 1}` : null);
  steps += 1;
};

export const send = (device: Device) => {
  const change = devices[device].pending[0];
  if (!free() || change === undefined) return;
  server.receive(change);
  steps += 1;
};

export const pull = (device: Device) => {
  const replica = devices[device];
  const entry = server.entries[replica.cursor];
  if (!free() || entry === undefined) return;
  replica.apply(entry);
  steps += 1;
};

// Invariant: [Module 11 §4.4](../../../../modules/11-edge-and-distributed-sqlite.md#44-offline-first-sync-with-your-own-log) — two devices that have the whole log and nothing pending show the same notes.
export const devicesConverge = (): boolean => {
  const { a, b } = devices;
  const end = server.entries.length;
  if (a.pending.length + b.pending.length > 0 || a.cursor !== end || b.cursor !== end) return true;
  return server.entries.every((e) => e.target === null || a.read(e.target) === b.read(e.target));
};

// Invariant: [Module 11 §4.4](../../../../modules/11-edge-and-distributed-sqlite.md#44-offline-first-sync-with-your-own-log) — every change is pending on its device or stands in the log.
export const noChangeIsLost = (): boolean =>
  [devices.a, devices.b].every((replica) =>
    [1, 2].every(
      (n) =>
        n > replica.last ||
        replica.pending.some((c) => c.n === n) ||
        server.entries.some((e) => e.device === replica.device && e.n === n),
    ),
  );

// Invariant: [Module 11 §4.4](../../../../modules/11-edge-and-distributed-sqlite.md#44-offline-first-sync-with-your-own-log) — the log contains every change at most once.
export const eachChangeOnce = (): boolean =>
  server.entries.every(
    (e) => server.entries.filter((o) => o.device === e.device && o.n === e.n).length === 1,
  );

// Invariant: [Module 11 §4.4](../../../../modules/11-edge-and-distributed-sqlite.md#44-offline-first-sync-with-your-own-log) — a text is replaced only by a device that has seen it.
export const noBlindOverwrite = (): boolean =>
  server.entries.every((entry) => {
    const before = server.entries.findLast(
      (e) => e.seq < entry.seq && e.target !== null && e.target === entry.target,
    );
    return (
      before === undefined ||
      before.text === null ||
      before.text === entry.text ||
      before.device === entry.device ||
      before.seq <= entry.base
    );
  });
