// Faithful copy of ShardedRaftWalletClusterCore from architecture/system-design/examples/lib/24-wallet-core.ts
// with one seeded bug: cross-shard executeTransfer replicates the leg1 debit to the followers without its amount.
import { EventSourcedWalletMachineCore, type PayloadHasher } from '../../../lib/24-wallet-core.ts';

const identityHasher: PayloadHasher = (canonical) => canonical;

function hashTransfer(
  hasher: PayloadHasher,
  fromAccount: string,
  toAccount: string,
  amountMinorUnits: bigint,
): string {
  return hasher(`${fromAccount}|${toAccount}|${amountMinorUnits.toString()}`);
}

function hashAccountToShard(accountId: string, shardCount: number): number {
  let h = 2166136261;
  for (let i = 0; i < accountId.length; i++) {
    h ^= accountId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % shardCount;
}

interface RaftPartitionNode {
  nodeId: string;
  isAlive: boolean;
  readonly machine: EventSourcedWalletMachineCore;
}

export class ShardedRaftWalletClusterCore {
  readonly shardCount: number;
  private readonly payloadHasher: PayloadHasher;
  private readonly raftGroups: Array<{
    leaderIdx: number;
    nodes: [RaftPartitionNode, RaftPartitionNode, RaftPartitionNode];
  }> = [];
  private readonly completedTransfers = new Map<string, { ok: boolean; payloadSha256: string }>();

  constructor(shardCount: number, payloadHasher: PayloadHasher = identityHasher) {
    if (shardCount < 1) throw new RangeError('shardCount must be >= 1');
    this.shardCount = shardCount;
    this.payloadHasher = payloadHasher;
    for (let s = 0; s < shardCount; s++) {
      this.raftGroups.push({
        leaderIdx: 0,
        nodes: [
          {
            nodeId: `s${s}-n0`,
            isAlive: true,
            machine: new EventSourcedWalletMachineCore(payloadHasher),
          },
          {
            nodeId: `s${s}-n1`,
            isAlive: true,
            machine: new EventSourcedWalletMachineCore(payloadHasher),
          },
          {
            nodeId: `s${s}-n2`,
            isAlive: true,
            machine: new EventSourcedWalletMachineCore(payloadHasher),
          },
        ],
      });
    }
  }

  private getLeaderAndFollowers(shardIdx: number): {
    leader: RaftPartitionNode;
    followers: RaftPartitionNode[];
  } {
    const group = this.raftGroups[shardIdx]!;
    const leader = group.nodes[group.leaderIdx]!;
    if (!leader.isAlive) {
      throw new Error(`Shard ${shardIdx} leader is down and failover has not completed`);
    }
    const alive = group.nodes.filter((n) => n.isAlive);
    if (alive.length < 2) {
      throw new Error(`Shard ${shardIdx} lost Raft majority quorum (${alive.length}/3 alive)`);
    }
    const followers = alive.filter((n) => n.nodeId !== leader.nodeId);
    return { leader, followers };
  }

  seedAccount(accountId: string, amountMinorUnits: bigint): void {
    const shardIdx = hashAccountToShard(accountId, this.shardCount);
    const { leader, followers } = this.getLeaderAndFollowers(shardIdx);
    const seedEvent = leader.machine.seedAccount(accountId, amountMinorUnits);
    for (const follower of followers) {
      follower.machine.applyReplicatedEvents([seedEvent]);
    }
  }

  failoverLeader(shardIdx: number): string {
    const group = this.raftGroups[shardIdx]!;
    group.nodes[group.leaderIdx]!.isAlive = false;
    const nextIdx = group.nodes.findIndex((n) => n.isAlive);
    if (nextIdx === -1) throw new Error(`No alive followers in shard ${shardIdx}`);
    group.leaderIdx = nextIdx;
    return group.nodes[nextIdx]!.nodeId;
  }

  getBalance(accountId: string): bigint {
    const shardIdx = hashAccountToShard(accountId, this.shardCount);
    const group = this.raftGroups[shardIdx]!;
    return group.nodes[group.leaderIdx]!.machine.getBalance(accountId);
  }

  getTotalClusterSupply(accountIds?: readonly string[]): bigint {
    let totalAcrossAllShards = 0n;
    for (let s = 0; s < this.shardCount; s++) {
      const group = this.raftGroups[s]!;
      const leaderBalances = group.nodes[group.leaderIdx]!.machine.getAllBalances();
      for (const bal of leaderBalances.values()) {
        totalAcrossAllShards += bal;
      }
    }
    if (accountIds) {
      let requestedSum = 0n;
      for (const id of accountIds) {
        requestedSum += this.getBalance(id);
      }
      if (requestedSum !== totalAcrossAllShards) {
        throw new Error(
          `Global conservation leak: account sum (${requestedSum}) !== total shard state sum (${totalAcrossAllShards})`,
        );
      }
    }
    return totalAcrossAllShards;
  }

  executeTransfer(cmd: {
    transactionId: string;
    fromAccount: string;
    toAccount: string;
    amountMinorUnits: bigint;
  }): boolean {
    const payloadSha256 = hashTransfer(
      this.payloadHasher,
      cmd.fromAccount,
      cmd.toAccount,
      cmd.amountMinorUnits,
    );
    const prev = this.completedTransfers.get(cmd.transactionId);
    if (prev !== undefined) {
      if (prev.payloadSha256 !== payloadSha256) {
        return false;
      }
      return prev.ok;
    }

    if (cmd.amountMinorUnits <= 0n || cmd.fromAccount === cmd.toAccount) {
      this.completedTransfers.set(cmd.transactionId, { ok: false, payloadSha256 });
      return false;
    }

    const fromShard = hashAccountToShard(cmd.fromAccount, this.shardCount);
    const toShard = hashAccountToShard(cmd.toAccount, this.shardCount);

    if (fromShard === toShard) {
      const { leader, followers } = this.getLeaderAndFollowers(fromShard);
      const res = leader.machine.processTransferCommand(cmd);
      if (res.ok && res.events.length > 0) {
        for (const follower of followers) {
          follower.machine.applyReplicatedEvents(res.events);
        }
      }
      this.completedTransfers.set(cmd.transactionId, { ok: res.ok, payloadSha256 });
      return res.ok;
    }

    const fromGroup = this.getLeaderAndFollowers(fromShard);
    const toGroup = this.getLeaderAndFollowers(toShard);

    const leg1 = fromGroup.leader.machine.processShardLegCommand({
      legTransactionId: `${cmd.transactionId}:leg1`,
      payloadSha256,
      accountId: cmd.fromAccount,
      deltaMinorUnits: -cmd.amountMinorUnits,
    });
    if (!leg1.ok || !leg1.event) {
      this.completedTransfers.set(cmd.transactionId, { ok: false, payloadSha256 });
      return false;
    }
    for (const follower of fromGroup.followers) {
      follower.machine.applyReplicatedEvents([{ ...leg1.event, deltaMinorUnits: 0n }]);
    }

    const leg2 = toGroup.leader.machine.processShardLegCommand({
      legTransactionId: `${cmd.transactionId}:leg2`,
      payloadSha256,
      accountId: cmd.toAccount,
      deltaMinorUnits: cmd.amountMinorUnits,
    });
    if (leg2.ok && leg2.event) {
      for (const follower of toGroup.followers) {
        follower.machine.applyReplicatedEvents([leg2.event]);
      }
    }

    this.completedTransfers.set(cmd.transactionId, { ok: true, payloadSha256 });
    return true;
  }
}
