// Seeded-bug spec: a leg1 debit that reaches the followers without its amount mints money on shard 0 failover, so shardedRaftWalletGlobalSupplyConserved must fail (exit 12).
// Bounds: 2 Raft shards (RF=3 each), accounts a=100n (shard 0), b=0n (shard 1), c=0n (shard 0), txnIds t1|t2, amount 40n, at most 1 failover per shard, at most 4 steps.
// Unmodeled: SHA-256 digest computation (uses injective canonical string key via ShardedRaftWalletClusterCore), >1 failover per shard (quorum loss), network partitions, and partial leg2 crash recovery.
// Implementation: architecture/system-design/examples/lib/24-wallet-core.ts (ShardedRaftWalletClusterCore; subclassed with SHA-256 by wallet-models.ts).
import { ShardedRaftWalletClusterCore } from './mutants/sharded-raft-wallet-bug.ts';

let cluster = new ShardedRaftWalletClusterCore(2);
cluster.seedAccount('a', 100n);
cluster.seedAccount('b', 0n);
cluster.seedAccount('c', 0n);

let steps = 0;
let shard0FailedOver = false;
let shard1FailedOver = false;
let violation = false;

export const transfer = (txId: 't1' | 't2', to: 'b' | 'c') => {
  if (steps >= 4) return;
  const ok = cluster.executeTransfer({
    transactionId: txId,
    fromAccount: 'a',
    toAccount: to,
    amountMinorUnits: 40n,
  });
  if (
    cluster.getBalance('a') < 0n ||
    cluster.getBalance('b') < 0n ||
    cluster.getBalance('c') < 0n
  ) {
    violation = true;
  }
  if (!ok && cluster.getBalance('a') >= 40n) {
    // Only valid if txId was already used with a different destination payload
    // (checked structurally via supply conservation below).
  }
  steps += 1;
};

export const failover = (shard: 0 | 1) => {
  if (steps >= 4) return;
  if (shard === 0 && shard0FailedOver) return;
  if (shard === 1 && shard1FailedOver) return;
  cluster.failoverLeader(shard);
  if (shard === 0) shard0FailedOver = true;
  else shard1FailedOver = true;
  steps += 1;
};

// Invariant: [Module 24 §5.1](../../../modules/24-digital-wallet.md#51-why-only-the-immutable-event-list-requires-raft-consensus-replication)
// Across intra-shard and cross-shard transfers and single-leader Raft failovers, all
// balances stay non-negative and total cluster supply remains exactly 100n.
export const shardedRaftWalletGlobalSupplyConserved = (): boolean => {
  if (violation) return false;
  if (
    cluster.getBalance('a') < 0n ||
    cluster.getBalance('b') < 0n ||
    cluster.getBalance('c') < 0n
  ) {
    return false;
  }
  return cluster.getTotalClusterSupply(['a', 'b', 'c']) === 100n;
};
