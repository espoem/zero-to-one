// Seeded bug: identical to ../../../lib/02-retryable-writes.ts except that increment() does not look for a repeated number.
interface LastWrite {
  readonly number: number;
  readonly result: number;
}

/** A server that runs each numbered write of a session once, however often it arrives. */
export class WriteServerBug {
  private value = 0;
  private lastWrites = new Map<string, LastWrite>();

  get counter(): number {
    return this.value;
  }

  increment(session: string, number: number, amount: number): number {
    const last = this.lastWrites.get(session);
    if (last !== undefined && number < last.number) throw new Error('TransactionTooOld');

    this.value += amount;
    // invariant: the counter and the record of the write change together
    this.lastWrites.set(session, { number, result: this.value });
    return this.value;
  }
}
