// Seeded bug: a device ignores changes of a note that it has edited itself.
// Offline-first sync through one ordered log (Module 11 § 4.4).
// The demo server calls `decide` inside its write transaction. SyncLog and Replica are the same
// protocol on plain arrays: the TLA-ts model explores them, and a property test compares the demo with them.

/** One edit of a note on one device. `text` is null for a deletion. */
export interface Change {
  device: string;
  n: number; // 1, 2, 3 … for each device
  note: string;
  text: string | null;
  base: number; // the log position of the version that the user saw
}

/** The newest version of a note in the log. */
export interface Version {
  seq: number;
  device: string;
  text: string | null;
}

/** A change with its place in the log. `target` is the note that it changes, or null for none. */
export interface Entry extends Change {
  seq: number;
  target: string | null;
}

export type Decision =
  | { kind: 'accept'; target: string | null }
  | { kind: 'duplicate' }
  | { kind: 'mismatch' }; // the number is missing predecessors or belongs to another change

export const sameChange = (a: Change, b: Change): boolean =>
  a.device === b.device &&
  a.n === b.n &&
  a.note === b.note &&
  a.text === b.text &&
  a.base === b.base;

/** True if the writer of the change has never seen the version that it would replace. */
const unseen = (change: Change, version: Version | undefined): boolean =>
  version !== undefined && version.device !== change.device && version.seq > change.base;

/**
 * Decide what the server does with a change.
 * `last` is the highest accepted number of the device, `stored` the entry with the same number.
 */
export function decide(
  change: Change,
  last: number,
  stored: Change | undefined,
  versionOf: (note: string) => Version | undefined,
): Decision {
  if (stored !== undefined) return { kind: sameChange(stored, change) ? 'duplicate' : 'mismatch' };
  if (change.n !== last + 1) return { kind: 'mismatch' };

  const current = versionOf(change.note);
  const conflict =
    current !== undefined &&
    unseen(change, current) &&
    current.text !== null && // nothing is lost when an edit brings a deleted note back
    current.text !== change.text;
  if (!conflict) return { kind: 'accept', target: change.note };
  if (change.text === null) return { kind: 'accept', target: null }; // keep the text nobody deleted knowingly

  // Later edits from the same offline session continue the same copy, unless somebody else edited it.
  const copy = `${change.note}~${change.device}~${change.base}`;
  const free = !unseen(change, versionOf(copy));
  return { kind: 'accept', target: free ? copy : `${copy}~${change.n}` };
}

/** The server: an append-only list of accepted changes. */
export class SyncLog {
  readonly entries: Entry[] = [];

  receive(change: Change): Decision {
    const own = this.entries.filter((e) => e.device === change.device);
    const stored = own.find((e) => e.n === change.n);
    const decision = decide(change, own.length, stored, (note) =>
      this.entries.findLast((e) => e.target === note),
    );
    if (decision.kind === 'accept') {
      this.entries.push({ ...change, seq: this.entries.length + 1, target: decision.target });
    }
    return decision;
  }
}

/** A device: the confirmed state from the log, and its own changes that are not in the log yet. */
export class Replica {
  readonly device: string;
  readonly confirmed: (Version & { note: string })[] = [];
  readonly pending: Change[] = [];
  cursor = 0;
  last = 0;

  constructor(device: string) {
    this.device = device;
  }

  write(note: string, text: string | null): Change {
    const earlier = this.pending.findLast((c) => c.note === note);
    const seen = this.confirmed.find((v) => v.note === note);
    this.last += 1;
    const base = earlier?.base ?? seen?.seq ?? 0;
    const change = { device: this.device, n: this.last, note, text, base };
    this.pending.push(change);
    return change;
  }

  /** Apply one entry. Entries that arrive again are ignored. */
  apply(entry: Entry): void {
    if (entry.seq !== this.cursor + 1) return;
    this.cursor = entry.seq;
    if (entry.device === this.device && this.pending[0]?.n === entry.n) this.pending.shift();
    if (entry.target === null || this.pending.some((c) => c.note === entry.target)) return;
    const index = this.confirmed.findIndex((v) => v.note === entry.target);
    const version = { note: entry.target, seq: entry.seq, device: entry.device, text: entry.text };
    if (index === -1) this.confirmed.push(version);
    else this.confirmed[index] = version;
  }

  /** What the user sees: the confirmed text, replaced by the newest pending change. */
  read(note: string): string | null {
    const mine = this.pending.findLast((c) => c.note === note);
    if (mine !== undefined) return mine.text;
    return this.confirmed.find((v) => v.note === note)?.text ?? null;
  }
}
