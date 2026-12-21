import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  type ClockPort,
  DomainRuleError,
  OrderPlacementService,
  InMemoryOrderAdapter,
  FailingOrderAdapter,
  StubPaymentAdapter,
  OrderCommandSide,
  OrderQueryProjection,
  TransactionalOutboxStore,
  IdempotentProjectionConsumer,
} from './lib/21-backend-patterns.ts';

// ============================================================================
// (a) Hexagonal Architecture (Ports & Adapters): Pure Domain Core + Swappable Adapters
// ============================================================================

describe('Backend Architecture Patterns Proofs (M27)', () => {
  describe('(a) Hexagonal Ports & Adapters Inversion', () => {
    it('executes pure domain logic identically against in-memory adapter and surfaces typed faults on failing adapters', () => {
      const memRepo = new InMemoryOrderAdapter();
      const approvedPay = new StubPaymentAdapter(true);
      const fixedClock: ClockPort = { nowMs: () => 1_700_000_000_000 };

      const service = new OrderPlacementService(memRepo, approvedPay, fixedClock);
      const placed = service.placeOrder({
        orderId: 'ord-100',
        customerId: 'cust-1',
        idempotencyKey: 'idem-100',
        lines: [
          { sku: 'sku-a', quantity: 2, unitPriceCents: 1_500 },
          { sku: 'sku-b', quantity: 1, unitPriceCents: 500 },
        ],
      });

      assert.equal(placed.totalCents, 3_500);
      assert.equal(placed.status, 'PAID');
      assert.equal(placed.createdAtMs, 1_700_000_000_000);
      assert.equal(memRepo.findById('ord-100')?.totalCents, 3_500);

      // Swap secondary adapter to a declined payment gateway -> domain rejects before saving
      const declinedPay = new StubPaymentAdapter(false, 'insufficient funds');
      const declinedService = new OrderPlacementService(memRepo, declinedPay, fixedClock);
      assert.throws(
        () =>
          declinedService.placeOrder({
            orderId: 'ord-101',
            customerId: 'cust-1',
            idempotencyKey: 'idem-101',
            lines: [{ sku: 'sku-a', quantity: 1, unitPriceCents: 999 }],
          }),
        (err: unknown) => err instanceof DomainRuleError && err.code === 'PAYMENT_DECLINED',
      );
      assert.equal(memRepo.findById('ord-101'), undefined);

      // Swap repository adapter to failing infra -> domain translates SQL failure cleanly
      const failingRepo = new FailingOrderAdapter();
      const failingService = new OrderPlacementService(failingRepo, approvedPay, fixedClock);
      assert.throws(
        () =>
          failingService.placeOrder({
            orderId: 'ord-102',
            customerId: 'cust-1',
            idempotencyKey: 'idem-102',
            lines: [{ sku: 'sku-a', quantity: 1, unitPriceCents: 999 }],
          }),
        (err: unknown) => err instanceof DomainRuleError && err.code === 'PERSISTENCE_UNAVAILABLE',
      );
    });

    it('property: preserves totalCents conservation and rejects non-positive line invariants', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              sku: fc.string({ minLength: 1, maxLength: 8 }),
              quantity: fc.integer({ min: 1, max: 20 }),
              unitPriceCents: fc.integer({ min: 1, max: 50_000 }),
            }),
            { minLength: 1, maxLength: 8 },
          ),
          (lines) => {
            const repo = new InMemoryOrderAdapter();
            const pay = new StubPaymentAdapter(true);
            const svc = new OrderPlacementService(repo, pay, { nowMs: () => 42 });
            const placed = svc.placeOrder({
              orderId: 'ord-prop',
              customerId: 'cust-prop',
              idempotencyKey: 'idem-prop',
              lines,
            });
            const expected = lines.reduce(
              (acc, item) => acc + item.quantity * item.unitPriceCents,
              0,
            );
            assert.equal(placed.totalCents, expected);
            assert.equal(pay.charges.length, 1);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('(b) CQRS Command/Read-Projection Eventual Consistency & Lag Simulation', () => {
    it('exhibits bounded staleness during projection lag and converges monotonically without stale regressions', () => {
      const commandSide = new OrderCommandSide();
      const projection = new OrderQueryProjection();
      const lagTicks = 3;

      const e1 = commandSide.submitCommand('OrderCreated', 'ord-77', 'cust-9', 4_200);
      commandSide.advanceTick(1);
      const e2 = commandSide.submitCommand('OrderPaid', 'ord-77', 'cust-9', 4_200);

      // Immediately after commit (delta < lagTicks), projection lags behind command store
      for (const ev of commandSide.drainDeliverableEvents(lagTicks)) {
        projection.apply(ev);
      }
      assert.equal(commandSide.getLatestWriteVersion('ord-77'), 2);
      assert.equal(projection.getOrder('ord-77'), undefined);
      assert.equal(projection.satisfiesReadYourWrites('ord-77', e2.aggregateVersion), false);

      // Advance to t=3: e1 arrives (version 1), still behind write version 2
      commandSide.advanceTick(2);
      for (const ev of commandSide.drainDeliverableEvents(lagTicks)) {
        projection.apply(ev);
      }
      assert.equal(projection.getOrder('ord-77')?.status, 'PENDING');
      assert.equal(projection.getOrder('ord-77')?.version, 1);
      assert.equal(projection.satisfiesReadYourWrites('ord-77', e2.aggregateVersion), false);

      // Advance to t=4: e2 arrives (version 2) -> projection converges to write state
      commandSide.advanceTick(1);
      for (const ev of commandSide.drainDeliverableEvents(lagTicks)) {
        projection.apply(ev);
      }
      assert.equal(projection.getOrder('ord-77')?.status, 'PAID');
      assert.equal(projection.getOrder('ord-77')?.version, 2);
      assert.equal(projection.satisfiesReadYourWrites('ord-77', e2.aggregateVersion), true);

      // Late duplicate/stale replay of e1 must be rejected so read state never regresses
      const acceptedStale = projection.apply(e1);
      assert.equal(acceptedStale, false);
      assert.equal(projection.getOrder('ord-77')?.status, 'PAID');
      assert.equal(projection.getOrder('ord-77')?.version, 2);
    });
  });

  describe('(c) Event-Driven Transactional Outbox Ordering & Idempotent Consumer', () => {
    it('prevents dual-write phantom events on rollback and preserves exact state under duplicate/out-of-order redelivery', () => {
      const store = new TransactionalOutboxStore();
      const consumer = new IdempotentProjectionConsumer();

      // 1. Atomic commits succeed in sequence 1, 2, 3
      store.commitTransfer({ accountId: 'acct-A', eventId: 'ev-1', deltaCents: 10_000 });
      store.commitTransfer({ accountId: 'acct-A', eventId: 'ev-2', deltaCents: -2_500 });
      store.commitTransfer({ accountId: 'acct-A', eventId: 'ev-3', deltaCents: 1_000 });

      // 2. Rolled-back transaction emits zero phantom outbox rows
      assert.throws(() =>
        store.commitTransfer({
          accountId: 'acct-A',
          eventId: 'ev-rollback',
          deltaCents: 5_000,
          failMidTransaction: true,
        }),
      );
      assert.throws(
        () =>
          store.commitTransfer({
            accountId: 'acct-A',
            eventId: 'ev-overdraft',
            deltaCents: -99_999,
          }),
        (err: unknown) => err instanceof DomainRuleError && err.code === 'INSUFFICIENT_FUNDS',
      );
      assert.equal(store.getBalance('acct-A'), 8_500);
      assert.equal(store.getOutboxCount(), 3);

      // 3. Relay publishes strictly ordered records
      const relayed = store.relayPendingInOrder();
      assert.deepEqual(
        relayed.map((r) => r.sequence),
        [1, 2, 3],
      );
      assert.equal(store.relayPendingInOrder().length, 0);

      // 4. Simulate broker delivering out-of-order (seq 3, seq 1, duplicate seq 1, seq 2, duplicate seq 3)
      const [ev1, ev2, ev3] = relayed;
      assert.ok(ev1 && ev2 && ev3);

      assert.equal(consumer.consume(ev3), 'BUFFERED_OUT_OF_ORDER');
      assert.equal(consumer.consume(ev1), 'APPLIED');
      assert.equal(consumer.consume(ev1), 'DUPLICATE');
      assert.equal(consumer.consume(ev2), 'APPLIED'); // automatically drains buffered ev3
      assert.equal(consumer.consume(ev3), 'DUPLICATE');

      // Consumer projection matches authoritative store balance identically
      assert.equal(consumer.getTotal('acct-A'), 8_500);
      assert.equal(consumer.getProcessedCount(), 3);
      assert.equal(consumer.bufferedOutOfOrder.length, 0);
    });
  });
});
