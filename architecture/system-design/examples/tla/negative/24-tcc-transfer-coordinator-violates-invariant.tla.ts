// Seeded-bug spec: cancelPhase refunds after confirm, so tccConservesAndPreventsOutOfOrder must fail (exit 12).
// Bounds: accounts a=100n and b=0n, txnIds t1|t2, amounts 40n|60n, try/confirm/cancel actions (including out-of-order cancel), at most 4 steps.
// Unmodeled: SHA-256 digest computation (uses injective canonical string key via TccTransferCoordinatorCore), coordinator crash persistence, and unsafeCreditReceiverFirstBug flag.
// Implementation: architecture/system-design/examples/lib/24-wallet-core.ts (TccTransferCoordinatorCore; subclassed with SHA-256 by wallet-models.ts).
import { TccTransferCoordinatorCore } from './mutants/tcc-transfer-coordinator-bug.ts';

let coord = new TccTransferCoordinatorCore();
coord.seedAccount('a', 100n);
coord.seedAccount('b', 0n);

let steps = 0;
let t1State: 'NONE' | 'TRIED' | 'FAILED' | 'CONFIRMED' | 'CANCELLED' | 'TOMBSTONED' = 'NONE';
let t1Amt: 0 | 40 | 60 = 0;
let t2State: 'NONE' | 'TRIED' | 'FAILED' | 'CONFIRMED' | 'CANCELLED' | 'TOMBSTONED' = 'NONE';
let t2Amt: 0 | 40 | 60 = 0;
let violation = false;

const getState = (id: 't1' | 't2') => (id === 't1' ? t1State : t2State);
const setState = (
  id: 't1' | 't2',
  s: 'NONE' | 'TRIED' | 'FAILED' | 'CONFIRMED' | 'CANCELLED' | 'TOMBSTONED',
) => {
  if (id === 't1') t1State = s;
  else t2State = s;
};
const getAmt = (id: 't1' | 't2') => (id === 't1' ? t1Amt : t2Amt);
const setAmt = (id: 't1' | 't2', a: 0 | 40 | 60) => {
  if (id === 't1') t1Amt = a;
  else t2Amt = a;
};

export const tryTx = (txId: 't1' | 't2', amount: 40 | 60) => {
  if (steps >= 4) return;
  const st = getState(txId);
  const prevAmt = getAmt(txId);
  const res = coord.tryPhase({
    transactionId: txId,
    fromAccount: 'a',
    toAccount: 'b',
    amountMinorUnits: BigInt(amount),
  });
  if (st === 'TOMBSTONED' || st === 'CANCELLED') {
    if (res.ok) violation = true;
  } else if (st === 'CONFIRMED') {
    if (prevAmt !== amount && res.ok) violation = true;
    if (prevAmt === amount && !res.ok) violation = true;
  } else if (st === 'TRIED') {
    if (prevAmt !== amount && res.ok) violation = true;
    if (prevAmt === amount && !res.ok) violation = true;
  } else if (st === 'FAILED') {
    if (res.ok) violation = true;
  } else {
    setAmt(txId, amount);
    setState(txId, res.ok ? 'TRIED' : 'FAILED');
  }
  steps += 1;
};

export const confirmTx = (txId: 't1' | 't2') => {
  if (steps >= 4) return;
  const st = getState(txId);
  const res = coord.confirmPhase(txId);
  if (st === 'TRIED') {
    if (!res.ok) violation = true;
    setState(txId, 'CONFIRMED');
  } else if (st === 'CONFIRMED') {
    if (!res.ok) violation = true;
  } else {
    if (res.ok) violation = true;
  }
  steps += 1;
};

export const cancelTx = (txId: 't1' | 't2', amount: 40 | 60) => {
  if (steps >= 4) return;
  const st = getState(txId);
  const prevAmt = getAmt(txId);
  const res = coord.cancelPhase({
    transactionId: txId,
    fromAccount: 'a',
    toAccount: 'b',
    amountMinorUnits: BigInt(amount),
  });
  if (st === 'NONE') {
    if (!res.ok || !res.outOfOrderTombstoned) violation = true;
    setAmt(txId, amount);
    setState(txId, 'TOMBSTONED');
  } else if (prevAmt !== amount) {
    if (res.ok) violation = true;
  } else if (st === 'CONFIRMED') {
    if (res.ok) violation = true;
  } else if (st === 'TRIED') {
    if (!res.ok) violation = true;
    setState(txId, 'CANCELLED');
  } else if (st === 'FAILED') {
    if (!res.ok) violation = true;
    setState(txId, 'CANCELLED');
  } else {
    if (!res.ok) violation = true;
  }
  steps += 1;
};

// Invariant: [Module 24 §2.3](../../../modules/24-digital-wallet.md#23-tcc-crash-recovery-phase-status-table-and-the-out-of-order-cancel-tombstone)
// Balances stay non-negative, total money equals 100n minus in-flight Try debits,
// out-of-order Cancel tombstones reject late Try, and Cancel after Confirm is rejected.
export const tccConservesAndPreventsOutOfOrder = (): boolean => {
  if (violation) return false;
  const a = coord.getBalance('a');
  const b = coord.getBalance('b');
  if (a < 0n || b < 0n) return false;
  const inFlight =
    (t1State === 'TRIED' ? BigInt(t1Amt) : 0n) + (t2State === 'TRIED' ? BigInt(t2Amt) : 0n);
  return a + b + inFlight === 100n;
};
