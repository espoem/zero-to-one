// Seeded-bug spec: OrderQueryProjection applies stale versions, so projectionMonotonicVersion must fail (exit 12).
// Bounds: one order 'o1', commands OrderCreated|OrderPaid|OrderShipped, lagTicks 1, up to 3 captured events, at most 4 steps.
// Unmodeled: multiple orders, broker partition rebalancing, snapshot compaction, and schema migrations.
// Implementation: architecture/system-design/examples/lib/21-backend-patterns.ts (OrderCommandSide, OrderQueryProjection).
import {
  OrderCommandSide,
  OrderQueryProjection,
  type OrderDomainEvent,
} from './mutants/cqrs-order-projection-bug.ts';

let cmdSide = new OrderCommandSide();
let projection = new OrderQueryProjection();
let pending: OrderDomainEvent[] = [];
let seen: OrderDomainEvent[] = [];
let steps = 0;
let highestAppliedVersion = 0;
let violation = false;

export const submit = (type: 'OrderCreated' | 'OrderPaid' | 'OrderShipped') => {
  if (steps >= 4) return;
  const ev = cmdSide.submitCommand(type, 'o1', 'c1', 100);
  pending = [...pending, ev];
  seen = [...seen, ev];
  steps += 1;
};

export const advanceAndDrain = () => {
  if (steps >= 4) return;
  cmdSide.advanceTick(1);
  const ready = cmdSide.drainDeliverableEvents(1);
  for (const ev of ready) {
    const applied = projection.apply(ev);
    if (applied) {
      if (ev.aggregateVersion <= highestAppliedVersion) violation = true;
      highestAppliedVersion = ev.aggregateVersion;
    } else if (ev.aggregateVersion > highestAppliedVersion) {
      violation = true;
    }
  }
  steps += 1;
};

export const deliverSeen = (idx: 0 | 1 | 2) => {
  if (steps >= 4 || idx >= seen.length) return;
  const ev = seen[idx]!;
  const beforeVer = projection.getOrder('o1')?.version ?? 0;
  const applied = projection.apply(ev);
  if (ev.aggregateVersion <= beforeVer) {
    if (applied) violation = true;
  } else {
    if (!applied) violation = true;
    highestAppliedVersion = ev.aggregateVersion;
  }
  steps += 1;
};

// Invariant: [Module 27 §2.7](../../../modules/27-backend-architecture-patterns.md#27-command-query-responsibility-segregation-cqrs)
// Projection version only strictly advances; duplicate or stale out-of-order deliveries
// return false and never regress the materialized order view.
export const projectionMonotonicVersion = (): boolean => {
  if (violation) return false;
  const row = projection.getOrder('o1');
  if (row === undefined) return highestAppliedVersion === 0;
  return (
    row.version === highestAppliedVersion &&
    projection.satisfiesReadYourWrites('o1', highestAppliedVersion)
  );
};
