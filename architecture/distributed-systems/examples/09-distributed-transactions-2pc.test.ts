import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type ParticipantState,
  SagaOrchestrator,
  type SagaStep,
  TwoPhaseParticipant,
} from './lib/09-transactions.ts';

export { type ParticipantState, SagaOrchestrator, type SagaStep, TwoPhaseParticipant };

describe('Module 09: Distributed Transactions, 2PC & Sagas', () => {
  test('2PC successfully commits across participants when all vote YES', () => {
    const p1 = new TwoPhaseParticipant();
    const p2 = new TwoPhaseParticipant();

    // Phase 1: Prepare
    const v1 = p1.prepare('account_A', true);
    const v2 = p2.prepare('account_B', true);
    assert.equal(v1 && v2, true);
    assert.equal(p1.state, 'PREPARED');
    assert.equal(p2.state, 'PREPARED');

    // Phase 2: Global Commit
    p1.commit();
    p2.commit();
    assert.equal(p1.state, 'COMMITTED');
    assert.equal(p2.state, 'COMMITTED');
    assert.equal(p1.heldLock, null);
    assert.equal(p2.heldLock, null);
  });

  test('2PC blocks participants with locks held if coordinator crashes during PREPARED', () => {
    const p1 = new TwoPhaseParticipant();
    const p2 = new TwoPhaseParticipant();

    p1.prepare('row_100', true);
    p2.prepare('row_200', true);

    // Coordinator crashes before broadcasting Phase 2 decision!
    // Invariants: Both participants remain locked in PREPARED state indefinitely
    assert.equal(p1.state, 'PREPARED');
    assert.equal(p2.state, 'PREPARED');
    assert.equal(p1.heldLock, 'row_100');
    assert.equal(p2.heldLock, 'row_200');
    // They cannot unilaterally release locks without coordinator resolution
  });

  test('Saga Orchestrator rolls back already committed steps when later step fails', () => {
    const context = {
      orderCreated: false,
      paymentCharged: 0,
      inventoryReserved: false,
    };

    const steps: SagaStep<typeof context>[] = [
      {
        name: 'CreateOrder',
        forward: (ctx) => {
          ctx.orderCreated = true;
          return true;
        },
        compensate: (ctx) => {
          ctx.orderCreated = false;
        },
      },
      {
        name: 'ChargePayment',
        forward: (ctx) => {
          ctx.paymentCharged = 100;
          return true;
        },
        compensate: (ctx) => {
          ctx.paymentCharged = 0; // Refund
        },
      },
      {
        name: 'ReserveInventory',
        forward: (_ctx) => {
          // Out of stock failure!
          return false;
        },
        compensate: (ctx) => {
          ctx.inventoryReserved = false;
        },
      },
    ];

    const saga = new SagaOrchestrator<typeof context>();
    const res = saga.execute(context, steps);

    assert.equal(res.success, false);
    assert.equal(res.rolledBack, true);
    // Compensations executed: Order cancelled, payment refunded
    assert.equal(context.orderCreated, false);
    assert.equal(context.paymentCharged, 0);
  });
});
