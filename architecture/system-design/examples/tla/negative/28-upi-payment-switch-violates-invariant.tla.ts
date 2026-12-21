// Seeded-bug spec: reconcile reverses credited timeouts, so upiMoneyConservedAndIdempotent must fail (exit 12).
// Bounds: accounts alice=100n and bob=0n, txnIds t1|t2, amount 40n, fault modes normal|decline|timeoutNoCredit|timeoutCredited, at most 3 steps.
// Unmodeled: >2 VPAs, multi-hop PSP queues, partial reversals, and clock-driven auto-reconcile timers.
// Implementation: architecture/system-design/examples/lib/case-studies-iv-models.ts (UpiPaymentSwitch).
import { UpiPaymentSwitch, type UpiTxnStatus } from './mutants/upi-payment-switch-bug.ts';

let sw = new UpiPaymentSwitch({ alice: 100n, bob: 0n });
let steps = 0;
let t1Status: 'NONE' | UpiTxnStatus = 'NONE';
let t1UncreditedPending = false;
let t2Status: 'NONE' | UpiTxnStatus = 'NONE';
let t2UncreditedPending = false;
let violation = false;

export const pay = (
  txnId: 't1' | 't2',
  fault: 'normal' | 'decline' | 'timeoutNoCredit' | 'timeoutCredited',
) => {
  if (steps >= 3) return;
  const prevStatus = txnId === 't1' ? t1Status : t2Status;
  const rec = sw.initiatePay('' + txnId, 'alice', 'bob', 40n, {
    remitterDecline: fault === 'decline',
    beneficiaryTimeout: fault === 'timeoutNoCredit' || fault === 'timeoutCredited',
    beneficiaryActualCreditOnTimeout: fault === 'timeoutCredited',
  });
  if (prevStatus !== 'NONE') {
    if (rec.status !== prevStatus) violation = true;
  } else {
    if (txnId === 't1') {
      t1Status = rec.status;
      t1UncreditedPending = fault === 'timeoutNoCredit';
    } else {
      t2Status = rec.status;
      t2UncreditedPending = fault === 'timeoutNoCredit';
    }
  }
  steps += 1;
};

export const reconcile = (txnId: 't1' | 't2') => {
  if (steps >= 3) return;
  const prevStatus = txnId === 't1' ? t1Status : t2Status;
  if (prevStatus === 'NONE') return;
  const rec = sw.reconcile(txnId);
  if (prevStatus !== 'PENDING_CREDIT' && rec.status !== prevStatus) violation = true;
  if (prevStatus === 'PENDING_CREDIT') {
    const uncredited = txnId === 't1' ? t1UncreditedPending : t2UncreditedPending;
    const expected: UpiTxnStatus = uncredited ? 'REVERSED' : 'SUCCESS';
    if (rec.status !== expected) violation = true;
    if (txnId === 't1') {
      t1Status = rec.status;
      t1UncreditedPending = false;
    } else {
      t2Status = rec.status;
      t2UncreditedPending = false;
    }
  }
  steps += 1;
};

// Invariant: [Module 28 §1.2](../../../modules/28-canonical-designs-case-studies-iv.md#12-core-architectural-invariants)
// Balances remain non-negative, total money plus uncredited in-flight debits equals 100n,
// retries return identical status, and reconciliation settles PENDING_CREDIT without minting money.
export const upiMoneyConservedAndIdempotent = (): boolean => {
  if (violation) return false;
  const alice = sw.balances.get('alice') ?? 0n;
  const bob = sw.balances.get('bob') ?? 0n;
  if (alice < 0n || bob < 0n) return false;
  const inFlight = (t1UncreditedPending ? 40n : 0n) + (t2UncreditedPending ? 40n : 0n);
  return sw.totalMoney() + inFlight === 100n;
};
