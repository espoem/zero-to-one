// Seeded-bug spec: mutant violates brokerageMarginConserved with a seeded bug, so exit 12 is expected.
// Bounds: initial margin 1000n, orders o1|o2, qty 1|2, limit price 300n|500n, fills qty 1|2, at most 3 place/fill/cancel actions.
// Unmodeled: multiple symbols, exchange partial fills beyond 2, margin calls, and concurrent order placement races.
// Implementation: architecture/system-design/examples/lib/case-studies-iv-models.ts (BrokerageOmsRms).
import { BrokerageOmsRms } from './mutants/brokerage-oms-rms-bug.ts';

const oms = new BrokerageOmsRms(1000n);
let steps = 0;
let violation = false;

export const placeBuyOrder = (id: 'o1' | 'o2', qty: 1 | 2, price: 300 | 500) => {
  if (steps >= 3) return;
  const order = oms.placeBuyOrder(id, 'SYM', qty, BigInt(price));
  if (order.clientOrderId !== id) violation = true;
  steps += 1;
};

export const applyFill = (id: 'o1' | 'o2', fillQty: 1 | 2) => {
  if (steps >= 3) return;
  try {
    oms.applyExchangeFill(id, fillQty);
  } catch {
    // Illegal fills on unknown/terminal/over-filled orders are rejected without state change.
  }
  steps += 1;
};

export const cancelOrder = (id: 'o1' | 'o2') => {
  if (steps >= 3) return;
  try {
    oms.cancelOrder(id);
  } catch {
    // Terminal orders cannot be cancelled and leave state unchanged.
  }
  steps += 1;
};

// Invariant: [Module 28 §6.1](../../../modules/28-canonical-designs-case-studies-iv.md#61-dual-path-architecture-market-data-fan-out-vs-transactional-omsrms)
// RMS margin is conserved across reservations, fills, and cancellations: available + blocked always equals initial margin and never goes negative.
export const brokerageMarginConserved = (): boolean => {
  if (violation) return false;
  return (
    oms.availableMarginMinor + oms.blockedMarginMinor === 1000n &&
    oms.availableMarginMinor >= 0n &&
    oms.blockedMarginMinor >= 0n
  );
};
