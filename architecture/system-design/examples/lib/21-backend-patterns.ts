// Extracted from 21-backend-patterns.test.ts for hex, CQRS, outbox and idempotent consumer proofs.
export interface OrderLine {
  readonly sku: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export interface PlacedOrder {
  readonly orderId: string;
  readonly customerId: string;
  readonly totalCents: number;
  readonly status: 'PAID';
  readonly createdAtMs: number;
}

export interface OrderRepositoryPort {
  save(order: PlacedOrder): void;
  findById(orderId: string): PlacedOrder | undefined;
}

export interface PaymentGatewayPort {
  charge(
    customerId: string,
    amountCents: number,
    idempotencyKey: string,
  ): { readonly ok: boolean; readonly reason?: string };
}

export interface ClockPort {
  nowMs(): number;
}

export class DomainRuleError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class OrderPlacementService {
  readonly #orders: OrderRepositoryPort;
  readonly #payments: PaymentGatewayPort;
  readonly #clock: ClockPort;

  constructor(orders: OrderRepositoryPort, payments: PaymentGatewayPort, clock: ClockPort) {
    this.#orders = orders;
    this.#payments = payments;
    this.#clock = clock;
  }

  placeOrder(input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly lines: readonly OrderLine[];
    readonly idempotencyKey: string;
  }): PlacedOrder {
    if (input.lines.length === 0) {
      throw new DomainRuleError('EMPTY_ORDER', 'Order must contain at least one line item.');
    }

    let totalCents = 0;
    for (const line of input.lines) {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
        throw new DomainRuleError('INVALID_QUANTITY', `Invalid quantity for ${line.sku}`);
      }
      if (!Number.isInteger(line.unitPriceCents) || line.unitPriceCents <= 0) {
        throw new DomainRuleError('INVALID_PRICE', `Invalid unit price for ${line.sku}`);
      }
      totalCents += line.quantity * line.unitPriceCents;
    }

    const existing = this.#orders.findById(input.orderId);
    if (existing) {
      return existing;
    }

    const payment = this.#payments.charge(input.customerId, totalCents, input.idempotencyKey);
    if (!payment.ok) {
      throw new DomainRuleError(
        'PAYMENT_DECLINED',
        payment.reason ?? 'Payment gateway declined charge.',
      );
    }

    const placed: PlacedOrder = {
      orderId: input.orderId,
      customerId: input.customerId,
      totalCents,
      status: 'PAID',
      createdAtMs: this.#clock.nowMs(),
    };

    try {
      this.#orders.save(placed);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'unknown repository error';
      throw new DomainRuleError('PERSISTENCE_UNAVAILABLE', `Failed to persist order: ${detail}`);
    }

    return placed;
  }
}

export class InMemoryOrderAdapter implements OrderRepositoryPort {
  readonly #store = new Map<string, PlacedOrder>();

  save(order: PlacedOrder): void {
    this.#store.set(order.orderId, order);
  }

  findById(orderId: string): PlacedOrder | undefined {
    return this.#store.get(orderId);
  }
}

export class FailingOrderAdapter implements OrderRepositoryPort {
  save(): void {
    throw new Error('SQLSTATE 53300: connection pool exhausted');
  }

  findById(): PlacedOrder | undefined {
    return undefined;
  }
}

export class StubPaymentAdapter implements PaymentGatewayPort {
  readonly charges: Array<{ customerId: string; amountCents: number; idempotencyKey: string }> = [];
  readonly #shouldApprove: boolean;
  readonly #declineReason: string | undefined;

  constructor(shouldApprove: boolean, declineReason?: string) {
    this.#shouldApprove = shouldApprove;
    this.#declineReason = declineReason;
  }

  charge(customerId: string, amountCents: number, idempotencyKey: string) {
    this.charges.push({ customerId, amountCents, idempotencyKey });
    return this.#shouldApprove
      ? { ok: true }
      : {
          ok: false,
          ...(this.#declineReason !== undefined ? { reason: this.#declineReason } : {}),
        };
  }
}

// ============================================================================
// (b) CQRS: Command Store vs. Asynchronous Read Projection with Lag Simulation
// ============================================================================

export interface OrderDomainEvent {
  readonly eventId: string;
  readonly orderId: string;
  readonly aggregateVersion: number;
  readonly type: 'OrderCreated' | 'OrderPaid' | 'OrderShipped';
  readonly customerId: string;
  readonly totalCents: number;
  readonly committedAtTick: number;
}

export interface OrderReadRow {
  readonly orderId: string;
  readonly customerId: string;
  readonly totalCents: number;
  readonly status: 'PENDING' | 'PAID' | 'SHIPPED';
  readonly version: number;
}

export class OrderCommandSide {
  #tick = 0;
  readonly #versions = new Map<string, number>();
  readonly #bus: OrderDomainEvent[] = [];

  advanceTick(steps = 1): number {
    this.#tick += steps;
    return this.#tick;
  }

  currentTick(): number {
    return this.#tick;
  }

  submitCommand(
    type: OrderDomainEvent['type'],
    orderId: string,
    customerId: string,
    totalCents: number,
  ): OrderDomainEvent {
    const nextVersion = (this.#versions.get(orderId) ?? 0) + 1;
    this.#versions.set(orderId, nextVersion);
    const event: OrderDomainEvent = {
      eventId: `${orderId}:v${nextVersion}`,
      orderId,
      aggregateVersion: nextVersion,
      type,
      customerId,
      totalCents,
      committedAtTick: this.#tick,
    };
    this.#bus.push(event);
    return event;
  }

  getLatestWriteVersion(orderId: string): number {
    return this.#versions.get(orderId) ?? 0;
  }

  drainDeliverableEvents(lagTicks: number): OrderDomainEvent[] {
    const ready: OrderDomainEvent[] = [];
    for (let i = this.#bus.length - 1; i >= 0; i--) {
      const ev = this.#bus[i];
      if (ev && this.#tick - ev.committedAtTick >= lagTicks) {
        ready.unshift(ev);
        this.#bus.splice(i, 1);
      }
    }
    return ready;
  }
}

export class OrderQueryProjection {
  readonly #views = new Map<string, OrderReadRow>();

  apply(event: OrderDomainEvent): boolean {
    const current = this.#views.get(event.orderId);
    // Reject stale or duplicate events whose aggregateVersion is not strictly newer
    if (current && event.aggregateVersion <= current.version) {
      return false;
    }

    const status: OrderReadRow['status'] =
      event.type === 'OrderCreated' ? 'PENDING' : event.type === 'OrderPaid' ? 'PAID' : 'SHIPPED';

    this.#views.set(event.orderId, {
      orderId: event.orderId,
      customerId: event.customerId,
      totalCents: event.totalCents,
      status,
      version: event.aggregateVersion,
    });
    return true;
  }

  getOrder(orderId: string): OrderReadRow | undefined {
    return this.#views.get(orderId);
  }

  satisfiesReadYourWrites(orderId: string, minExpectedVersion: number): boolean {
    const row = this.#views.get(orderId);
    return row !== undefined && row.version >= minExpectedVersion;
  }
}

// ============================================================================
// (c) Event-Driven Transactional Outbox + Idempotent Consumer Deduplication
// ============================================================================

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

    // Atomic state + outbox commit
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
    if (this.#processedEventIds.has(event.eventId)) {
      return 'DUPLICATE';
    }

    const expectedSeq = (this.#lastSequenceByAggregate.get(event.aggregateId) ?? 0) + 1;
    if (event.sequence > expectedSeq) {
      this.bufferedOutOfOrder.push(event);
      return 'BUFFERED_OUT_OF_ORDER';
    }
    if (event.sequence < expectedSeq) {
      return 'DUPLICATE';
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

// ============================================================================
// Verification Suite
// ============================================================================
