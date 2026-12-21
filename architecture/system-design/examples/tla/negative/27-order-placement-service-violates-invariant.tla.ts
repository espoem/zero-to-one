// Seeded-bug spec: placeOrder charges before checking saved orders, so orderPlacementIdempotentAndAtomic must fail (exit 12).
// Bounds: orderId 'o1', qty 0|1, unitPriceCents 100, payment approve true|false, repository fail true|false, at most 3 steps.
// Unmodeled: multiple orders, multi-line baskets, partial refunds, and distributed payment-repo two-phase commit.
// Implementation: architecture/system-design/examples/lib/21-backend-patterns.ts (OrderPlacementService, InMemoryOrderAdapter).
import {
  DomainRuleError,
  InMemoryOrderAdapter,
  OrderPlacementService,
  type PaymentGatewayPort,
} from './mutants/order-placement-service-bug.ts';

let repo = new InMemoryOrderAdapter();
let shouldApprove = true;
let shouldFailSave = false;
let charges = 0;

const ordersPort = {
  save: (order: {
    readonly orderId: string;
    readonly customerId: string;
    readonly totalCents: number;
    readonly status: 'PAID';
    readonly createdAtMs: number;
  }) => {
    if (shouldFailSave) throw new Error('pool exhausted');
    repo.save(order);
  },
  findById: (orderId: string) => repo.findById(orderId),
};

const paymentPort: PaymentGatewayPort = {
  charge: () => {
    charges += 1;
    return shouldApprove ? { ok: true } : { ok: false, reason: 'declined' };
  },
};

let service = new OrderPlacementService(ordersPort, paymentPort, { nowMs: () => 1000 });
let steps = 0;
let saved = false;
let violation = false;

export const place = (qty: 0 | 1, approve: boolean, failSave: boolean) => {
  if (steps >= 3) return;
  shouldApprove = approve;
  shouldFailSave = failSave;
  const chargesBefore = charges;
  let threw = false;
  try {
    const out = service.placeOrder({
      orderId: 'o1',
      customerId: 'c1',
      lines: [{ sku: 's1', quantity: qty, unitPriceCents: 100 }],
      idempotencyKey: 'k1',
    });
    if (out.orderId !== 'o1' || out.totalCents !== 100 || out.status !== 'PAID') {
      violation = true;
    }
  } catch (err) {
    threw = true;
    if (!(err instanceof DomainRuleError)) violation = true;
    if (saved && qty === 1) violation = true;
  }

  if (!threw) {
    if (qty === 0) violation = true;
    if (saved) {
      if (charges !== chargesBefore) violation = true;
    } else {
      if (!approve || failSave) violation = true;
      if (charges !== chargesBefore + 1) violation = true;
      saved = true;
    }
  } else if (qty === 0 && charges !== chargesBefore) {
    violation = true;
  }
  steps += 1;
};

// Invariant: [Module 27 §2.2](../../../modules/27-backend-architecture-patterns.md#22-hexagonal-architecture-ports-and-adapters)
// Invalid quantities never charge, duplicate placement of a saved order never issues a
// second charge, and repository failures raise DomainRuleError without marking the order saved.
export const orderPlacementIdempotentAndAtomic = (): boolean => {
  if (violation) return false;
  const stored = repo.findById('o1');
  return saved ? stored !== undefined : stored === undefined;
};
