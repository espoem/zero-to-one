// Seeded-bug spec: a follower overwrites the balance with the delta (exit 12).
// Bounds: one leader with three events (a seed and one transfer), one follower, messages with one or two events in any order, also repeated.
// Unmodeled: elections, a leader that loses events, snapshots, and SHA-256 (the core uses the canonical string).
// Implementation: architecture/system-design/examples/lib/24-wallet-core.ts (EventSourcedWalletMachineCore).
import {
  EventSourcedWalletMachineCore,
  type WalletEvent,
} from './mutants/wallet-misapplies-replicated.ts';

const leader = new EventSourcedWalletMachineCore();
const events: WalletEvent[] = [
  leader.seedAccount('a', 100n),
  ...leader.processTransferCommand({
    transactionId: 't1',
    fromAccount: 'a',
    toAccount: 'b',
    amountMinorUnits: 40n,
  }).events,
];

let follower = new EventSourcedWalletMachineCore();

export const deliver = (first: 1 | 2 | 3, count: 1 | 2) => {
  try {
    follower.applyReplicatedEvents(events.slice(first - 1, first - 1 + count));
  } catch {
    // The follower refused events after a gap. The leader sends the missing ones again.
  }
};

// Invariant: [Module 24 §5.1](../../../modules/24-digital-wallet.md#51-why-only-the-immutable-event-list-requires-raft-consensus-replication)
// The log of the follower is always a prefix of the log of the leader.
export const followerLogIsAPrefix = (): boolean =>
  follower.getEvents().every((event, index) => event.seq === events[index]!.seq);

// Invariant: [Module 24 §5.1](../../../modules/24-digital-wallet.md#51-why-only-the-immutable-event-list-requires-raft-consensus-replication)
// A follower with as many events as the leader has the same balances.
export const completeFollowerHasTheSameBalances = (): boolean =>
  follower.getEvents().length < events.length ||
  (follower.getBalance('a') === 60n && follower.getBalance('b') === 40n);
