import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type DedupeRecord,
  IdempotentRpcServer,
  PhiAccrualFailureDetector,
  decorrelatedJitterBackoff,
  fullJitterBackoff,
} from './lib/02-rpc-and-detectors.ts';

export {
  type DedupeRecord,
  IdempotentRpcServer,
  PhiAccrualFailureDetector,
  decorrelatedJitterBackoff,
  fullJitterBackoff,
};

describe('Module 02: Networks, RPC & Failure Detectors', () => {
  test('Idempotency table ensures single execution across retried RPCs', () => {
    let balance = 1000;
    const server = new IdempotentRpcServer<{ amount: number }, { balance: number }>((req) => {
      balance += req.amount;
      return { balance };
    });

    // Client executes transfer of $500
    const call1 = server.execute('client_A', 1, { amount: 500 });
    assert.equal(call1.res.balance, 1500);
    assert.equal(call1.replayed, false);
    assert.equal(server.totalExecutions, 1);

    // Network timeout occurs, client retries identical request (same clientId and seqNum)
    const call2 = server.execute('client_A', 1, { amount: 500 });
    assert.equal(call2.res.balance, 1500);
    assert.equal(call2.replayed, true); // Result returned from dedupe cache
    assert.equal(server.totalExecutions, 1); // Handler NOT re-executed!

    // Next sequential call
    const call3 = server.execute('client_A', 2, { amount: 100 });
    assert.equal(call3.res.balance, 1600);
    assert.equal(server.totalExecutions, 2);
  });

  test('Jitter backoff spreads retry delays within bounds', () => {
    const sleep0 = fullJitterBackoff(0, 100, 1000, () => 0.5);
    const sleep3 = fullJitterBackoff(3, 100, 1000, () => 0.5);
    assert.ok(sleep0 <= 100);
    assert.ok(sleep3 <= 800);

    const decorr1 = decorrelatedJitterBackoff(200, 100, 5000, () => 0.5);
    assert.ok(decorr1 >= 100 && decorr1 <= 600);
  });

  test('Phi-Accrual detector scales suspicion smoothly with elapsed delay', () => {
    const detector = new PhiAccrualFailureDetector(10);
    // Simulate heartbeats arriving around 100ms with natural network jitter
    const samples = [98, 102, 100, 95, 105, 99, 101, 100, 97, 103];
    let clock = 1000;
    detector.heartbeat(clock);
    for (const interval of samples) {
      clock += interval;
      detector.heartbeat(clock);
    }

    // Immediately after heartbeat (0ms elapsed): phi is 0
    assert.equal(detector.phi(clock), 0);

    // 120ms elapsed (slightly delayed): small suspicion
    const phiSmall = detector.phi(clock + 120);
    // 500ms elapsed (severe delay): high suspicion
    const phiHigh = detector.phi(clock + 500);

    assert.ok(phiSmall < phiHigh, `Expected phiSmall (${phiSmall}) < phiHigh (${phiHigh})`);
    assert.ok(phiHigh > 3.0, `Expected phiHigh (${phiHigh}) > 3.0`);
  });
});
