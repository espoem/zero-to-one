// Faithful copy of OrderPlacementService and adapters from architecture/system-design/examples/lib/21-backend-patterns.ts
// with one seeded bug: placeOrder charges payment before checking existing saved order.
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

    // Seeded bug: charges payment before checking whether order already exists.
    const payment = this.#payments.charge(input.customerId, totalCents, input.idempotencyKey);
    if (!payment.ok) {
      throw new DomainRuleError(
        'PAYMENT_DECLINED',
        payment.reason ?? 'Payment gateway declined charge.',
      );
    }

    const existing = this.#orders.findById(input.orderId);
    if (existing) {
      return existing;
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
