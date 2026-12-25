// Seeded bug: identical to ../../../lib/10-projection.ts except that begin() stores the token before the documents are copied.
/** The new value of a key, or undefined after a delete. */
export interface Change {
  readonly key: string;
  readonly value: number | undefined;
}

type Documents = Readonly<Record<string, number>>;

/** Keeps a copy of a collection up to date by following its changes. The process can crash at any time. */
export class ProjectionBug {
  // These two are stored in a database and survive a crash.
  private copy: Documents = {};
  private token: number | undefined;
  // These are only in memory.
  private position = 0;
  private applied = 0;
  private pending: Change | undefined;

  get documents(): Documents {
    return this.copy;
  }

  /** True if all changes of the log are in the copy. */
  isCurrent(log: readonly Change[]): boolean {
    return this.applied === log.length;
  }

  /** False until a first copy was finished and saved. A crash before this means: begin again. */
  get hasToken(): boolean {
    return this.token !== undefined;
  }

  /** Notes the end of the log before the documents are read. Only `save` stores it. */
  begin(end: number): void {
    this.token = end;
    this.position = end;
    this.applied = end;
    this.pending = undefined;
  }

  /** Stores the documents that were read after `begin`. They can already contain later changes. */
  load(documents: Documents): void {
    this.copy = documents;
  }

  receive(log: readonly Change[]): void {
    if (this.pending !== undefined || this.position === log.length) return;
    this.pending = log[this.position];
    this.position += 1;
  }

  /** Sets the new value. The same change can be applied again without harm. */
  apply(): void {
    if (this.pending === undefined) return;
    const { key, value } = this.pending;
    const others = Object.entries(this.copy).filter(([other]) => other !== key);
    this.copy = Object.fromEntries(value === undefined ? others : [...others, [key, value]]);
    this.pending = undefined;
    this.applied = this.position;
  }

  /** Remembers how far the copy is. Only changes that are already in the copy count. */
  save(): void {
    // invariant: every change before the token is in the copy
    this.token = this.applied;
  }

  /** The process starts again from the stored token. */
  crash(): void {
    this.begin(this.token ?? 0);
  }
}
