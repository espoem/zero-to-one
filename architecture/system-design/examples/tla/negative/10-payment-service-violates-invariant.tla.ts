// Seeded-bug spec: PaymentService omits duplicate-order guard, so paymentIdempotentAndConsistent must fail (exit 12).
// Bounds: idempotencyKeys k1|k2, orderIds o1|o2, amountMinor 100|200, currency 'USD', PSP outcome SUCCEEDED|FAILED|TIMEOUT, settlements SUCCEEDED|FAILED, at most 3 steps.
// Unmodeled: concurrent in-flight PSP charges, partial captures, refunds, currency conversion, and persistent DB crash recovery.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (PaymentService, PspTimeoutError).
import {
  PaymentService,
  PspTimeoutError,
  type PaymentStatus,
  type PspClient,
} from './mutants/payment-service-bug.ts';

let nextOutcome: 'SUCCEEDED' | 'FAILED' | 'TIMEOUT' = 'SUCCEEDED';
let pspCallCount = 0;

const psp: PspClient = {
  charge: () => {
    pspCallCount += 1;
    if (nextOutcome === 'TIMEOUT') {
      throw new PspTimeoutError();
    }
    return nextOutcome;
  },
};

let service = new PaymentService(psp);
let steps = 0;
let violation = false;
let k1Used = false;
let k1Order: 'none' | 'o1' | 'o2' = 'none';
let k1Amount: 0 | 100 | 200 = 0;
let k1Status: 'NONE' | PaymentStatus = 'NONE';
let k2Used = false;
let k2Order: 'none' | 'o1' | 'o2' = 'none';
let k2Amount: 0 | 100 | 200 = 0;
let k2Status: 'NONE' | PaymentStatus = 'NONE';

const activeCountForOrder = (orderId: 'o1' | 'o2'): number => {
  let c = 0;
  if (
    k1Used &&
    k1Order === orderId &&
    (k1Status === 'SUCCEEDED' || k1Status === 'PENDING_RECONCILIATION')
  ) {
    c += 1;
  }
  if (
    k2Used &&
    k2Order === orderId &&
    (k2Status === 'SUCCEEDED' || k2Status === 'PENDING_RECONCILIATION')
  ) {
    c += 1;
  }
  return c;
};

export const charge = (
  key: 'k1' | 'k2',
  orderId: 'o1' | 'o2',
  amount: 100 | 200,
  outcome: 'SUCCEEDED' | 'FAILED' | 'TIMEOUT',
) => {
  if (steps >= 3) return;
  nextOutcome = outcome;
  const callsBefore = pspCallCount;
  const isK1 = key === 'k1';
  const alreadyUsed = isK1 ? k1Used : k2Used;
  const prevOrder = isK1 ? k1Order : k2Order;
  const prevAmount = isK1 ? k1Amount : k2Amount;
  const orderHasActive = activeCountForOrder(orderId) > 0;

  let threw = false;
  let recStatus: PaymentStatus | null = null;
  let recPspCalls = 0;
  try {
    const rec = service.charge({
      idempotencyKey: key,
      orderId,
      amountMinor: amount,
      currency: 'USD',
    });
    recStatus = rec.status;
    recPspCalls = rec.pspCalls;
  } catch {
    threw = true;
    const expectedConflict = alreadyUsed && (prevOrder !== orderId || prevAmount !== amount);
    const expectedDupOrder = !alreadyUsed && orderHasActive;
    if (!expectedConflict && !expectedDupOrder) violation = true;
    if (pspCallCount !== callsBefore) violation = true;
  }

  if (!threw && recStatus !== null) {
    if (alreadyUsed) {
      if (prevOrder !== orderId || prevAmount !== amount) violation = true;
      if (pspCallCount !== callsBefore) violation = true;
      const expectedStatus = isK1 ? k1Status : k2Status;
      if (recStatus !== expectedStatus) violation = true;
    } else {
      if (orderHasActive) violation = true;
      if (pspCallCount !== callsBefore + 1 || recPspCalls !== 1) violation = true;
      const expected = outcome === 'TIMEOUT' ? 'PENDING_RECONCILIATION' : outcome;
      if (recStatus !== expected) violation = true;
      if (isK1) {
        k1Used = true;
        k1Order = orderId;
        k1Amount = amount;
        k1Status = recStatus;
      } else {
        k2Used = true;
        k2Order = orderId;
        k2Amount = amount;
        k2Status = recStatus;
      }
    }
  }
  steps += 1;
};

export const reconcile = (orderId: 'o1' | 'o2', settled: 'SUCCEEDED' | 'FAILED') => {
  if (steps >= 3) return;
  const expectedResolved =
    (k1Used && k1Order === orderId && k1Status === 'PENDING_RECONCILIATION' ? 1 : 0) +
    (k2Used && k2Order === orderId && k2Status === 'PENDING_RECONCILIATION' ? 1 : 0);
  const resolved = service.reconcileSettlement(new Map([[orderId, settled]]));
  if (resolved !== expectedResolved) violation = true;
  if (k1Used && k1Order === orderId && k1Status === 'PENDING_RECONCILIATION') k1Status = settled;
  if (k2Used && k2Order === orderId && k2Status === 'PENDING_RECONCILIATION') k2Status = settled;
  steps += 1;
};

// Invariant: [Module 10 §2.3](../../../modules/10-contention-inventory-and-financial-correctness.md#23-psp-timeouts-are-unknown-outcomes-not-failures)
// At most one SUCCEEDED or PENDING_RECONCILIATION payment exists per order, same-key retries
// never invoke the PSP twice, payload drift throws without side effects, and timeouts resolve
// only through settlement reconciliation.
export const paymentIdempotentAndConsistent = (): boolean => {
  if (violation) return false;
  return activeCountForOrder('o1') <= 1 && activeCountForOrder('o2') <= 1;
};
