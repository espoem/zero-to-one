// Faithful copy of OrderCommandSide and OrderQueryProjection from architecture/system-design/examples/lib/21-backend-patterns.ts
// with one seeded bug: OrderQueryProjection.apply() accepts stale and duplicate aggregate versions.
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
    // Seeded bug: omits aggregateVersion <= current.version stale/duplicate rejection.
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
