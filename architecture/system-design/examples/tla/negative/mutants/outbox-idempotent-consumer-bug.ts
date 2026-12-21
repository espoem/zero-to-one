// Faithful copy of TransactionalOutboxStore and IdempotentProjectionConsumer from architecture/system-design/examples/lib/21-backend-patterns.ts
// with one seeded bug: IdempotentProjectionConsumer.consume() omits both eventId dedup and stale-sequence rejection.
export class DomainRuleError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface OutboxRecord {
  readonly eventId: string;
  readonly aggregateId: string;
  readonly sequence: number;
  readonly deltaCents: number;
  published: boolean;
}

export class TransactionalOutboxStore {
  readonly #balances = new Map<string, number>();
  readonly #sequences = new Map<string, number>();
  readonly #outbox: OutboxRecord[] = [];

  commitTransfer(input: {
    readonly accountId: string;
    readonly eventId: string;
    readonly deltaCents: number;
    readonly failMidTransaction?: boolean;
  }): OutboxRecord {
    const prevBalance = this.#balances.get(input.accountId) ?? 0;
    const prevSeq = this.#sequences.get(input.accountId) ?? 0;
    const nextBalance = prevBalance + input.deltaCents;

    if (nextBalance < 0) {
      throw new DomainRuleError(
        'INSUFFICIENT_FUNDS',
        'Transaction aborted: negative balance forbidden.',
      );
    }
    if (input.failMidTransaction) {
      throw new Error('Simulated DB deadlock before COMMIT');
    }

    const nextSeq = prevSeq + 1;
    const record: OutboxRecord = {
      eventId: input.eventId,
      aggregateId: input.accountId,
      sequence: nextSeq,
      deltaCents: input.deltaCents,
      published: false,
    };

    this.#balances.set(input.accountId, nextBalance);
    this.#sequences.set(input.accountId, nextSeq);
    this.#outbox.push(record);
    return record;
  }

  relayPendingInOrder(): OutboxRecord[] {
    const pending = this.#outbox
      .filter((row) => !row.published)
      .sort((a, b) => a.aggregateId.localeCompare(b.aggregateId) || a.sequence - b.sequence);
    for (const row of pending) {
      row.published = true;
    }
    return pending;
  }

  getBalance(accountId: string): number {
    return this.#balances.get(accountId) ?? 0;
  }

  getOutboxCount(): number {
    return this.#outbox.length;
  }
}

export class IdempotentProjectionConsumer {
  readonly #processedEventIds = new Set<string>();
  readonly #lastSequenceByAggregate = new Map<string, number>();
  readonly #ledgerTotals = new Map<string, number>();
  readonly bufferedOutOfOrder: OutboxRecord[] = [];

  consume(event: OutboxRecord): 'APPLIED' | 'DUPLICATE' | 'BUFFERED_OUT_OF_ORDER' {
    // Seeded bug: omits duplicate eventId and stale sequence guards, double-applying replays.
    const expectedSeq = (this.#lastSequenceByAggregate.get(event.aggregateId) ?? 0) + 1;
    if (event.sequence > expectedSeq) {
      this.bufferedOutOfOrder.push(event);
      return 'BUFFERED_OUT_OF_ORDER';
    }

    this.#applySingle(event);
    this.#drainBuffered(event.aggregateId);
    return 'APPLIED';
  }

  #applySingle(event: OutboxRecord): void {
    this.#processedEventIds.add(event.eventId);
    this.#lastSequenceByAggregate.set(event.aggregateId, event.sequence);
    this.#ledgerTotals.set(
      event.aggregateId,
      (this.#ledgerTotals.get(event.aggregateId) ?? 0) + event.deltaCents,
    );
  }

  #drainBuffered(aggregateId: string): void {
    let progressed = true;
    while (progressed) {
      progressed = false;
      const expectedSeq = (this.#lastSequenceByAggregate.get(aggregateId) ?? 0) + 1;
      const idx = this.bufferedOutOfOrder.findIndex(
        (ev) => ev.aggregateId === aggregateId && ev.sequence === expectedSeq,
      );
      if (idx !== -1) {
        const [nextEv] = this.bufferedOutOfOrder.splice(idx, 1);
        if (nextEv && !this.#processedEventIds.has(nextEv.eventId)) {
          this.#applySingle(nextEv);
          progressed = true;
        }
      }
    }
  }

  getTotal(accountId: string): number {
    return this.#ledgerTotals.get(accountId) ?? 0;
  }

  getProcessedCount(): number {
    return this.#processedEventIds.size;
  }
}
