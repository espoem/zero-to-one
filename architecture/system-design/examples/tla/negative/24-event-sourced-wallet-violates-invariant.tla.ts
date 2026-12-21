// Seeded-bug spec: processTransferCommand skips idempotency check, so eventSourcedWalletConservedAndReplayable must fail (exit 12).
// Bounds: accounts a=100n and b=0n, txnIds t1|t2, amounts 40n|60n, at most 3 transfer commands plus replay check.
// Unmodeled: SHA-256 digest computation (uses injective canonical string key via EventSourcedWalletMachineCore), disk mmap serialization, and RocksDB compaction.
// Implementation: architecture/system-design/examples/lib/24-wallet-core.ts (EventSourcedWalletMachineCore; subclassed with SHA-256 by wallet-models.ts).
import { EventSourcedWalletMachineCore } from './mutants/event-sourced-wallet-bug.ts';

let machine = new EventSourcedWalletMachineCore();
machine.seedAccount('a', 100n);
machine.seedAccount('b', 0n);
let snapshot = machine.takeSnapshot();

let steps = 0;
let t1Done = false;
let t1Amt: 0 | 40 | 60 = 0;
let t2Done = false;
let t2Amt: 0 | 40 | 60 = 0;
let violation = false;

export const transfer = (txId: 't1' | 't2', amount: 40 | 60) => {
  if (steps >= 3) return;
  const seen = txId === 't1' ? t1Done : t2Done;
  const prevAmt = txId === 't1' ? t1Amt : t2Amt;
  const balA = machine.getBalance('a');
  const res = machine.processTransferCommand({
    transactionId: txId,
    fromAccount: 'a',
    toAccount: 'b',
    amountMinorUnits: BigInt(amount),
  });
  if (seen) {
    if (prevAmt !== amount) {
      if (res.ok || res.eventsEmitted !== 0) violation = true;
    } else if (!res.ok || res.eventsEmitted !== 0) {
      violation = true;
    }
  } else if (balA < BigInt(amount)) {
    if (res.ok || res.eventsEmitted !== 0) violation = true;
  } else {
    if (!res.ok || res.eventsEmitted !== 2) violation = true;
    if (txId === 't1') {
      t1Done = true;
      t1Amt = amount;
    } else {
      t2Done = true;
      t2Amt = amount;
    }
  }
  steps += 1;
};

export const checkpoint = () => {
  if (steps >= 3) return;
  snapshot = machine.takeSnapshot();
  steps += 1;
};

// Invariant: [Module 24 §3.2](../../../modules/24-digital-wallet.md#32-the-four-core-primitives-of-deterministic-event-sourcing)
// Wallet balances stay non-negative and sum to 100n, duplicate transactionIds emit zero
// events, and snapshot-plus-tail recovery reproduces live balances exactly.
export const eventSourcedWalletConservedAndReplayable = (): boolean => {
  if (violation) return false;
  const a = machine.getBalance('a');
  const b = machine.getBalance('b');
  if (a < 0n || b < 0n || a + b !== 100n) return false;
  const restored = EventSourcedWalletMachineCore.restoreFromSnapshotAndTail(
    snapshot,
    machine.getEvents(),
  );
  return (restored.get('a') ?? 0n) === a && (restored.get('b') ?? 0n) === b;
};
