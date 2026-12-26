// Faithful copy of architecture/system-design/examples/lib/24-wallet-core.ts
// with one seeded bug: a follower stores a replicated event but overwrites the balance with the delta.
// Dependency-free core extracted from wallet-models.ts so tla-ts can load it without node:crypto.
// wallet-models.ts subclasses these cores and injects SHA-256 payloadHasher.
export type PayloadHasher = (canonical: string) => string;

const identityHasher: PayloadHasher = (canonical) => canonical;

function hashTransfer(
  hasher: PayloadHasher,
  fromAccount: string,
  toAccount: string,
  amountMinorUnits: bigint,
): string {
  return hasher(`${fromAccount}|${toAccount}|${amountMinorUnits.toString()}`);
}

export interface TccPhaseStatusRecord {
  readonly transactionId: string;
  readonly fromAccount: string;
  readonly toAccount: string;
  readonly amountMinorUnits: bigint;
  readonly payloadSha256: string;
  tryStatus: 'NOT_SENT' | 'SUCCEEDED' | 'FAILED';
  secondPhase: 'NONE' | 'CONFIRM' | 'CANCEL';
  secondPhaseStatus: 'NOT_SENT' | 'COMPLETED';
  outOfOrderFlag: boolean;
}

export class TccTransferCoordinatorCore {
  private readonly balances = new Map<string, bigint>();
  readonly phaseStatusTable = new Map<string, TccPhaseStatusRecord>();
  private readonly payloadHasher: PayloadHasher;

  constructor(payloadHasher: PayloadHasher = identityHasher) {
    this.payloadHasher = payloadHasher;
  }

  seedAccount(accountId: string, initialMinorUnits: bigint): void {
    this.balances.set(accountId, initialMinorUnits);
  }

  getBalance(accountId: string): bigint {
    return this.balances.get(accountId) ?? 0n;
  }

  tryPhase(options: {
    transactionId: string;
    fromAccount: string;
    toAccount: string;
    amountMinorUnits: bigint;
    unsafeCreditReceiverFirstBug?: boolean;
  }): { ok: boolean; reason?: string } {
    if (options.amountMinorUnits <= 0n) {
      return { ok: false, reason: 'INVALID_AMOUNT' };
    }
    const payloadSha256 = hashTransfer(
      this.payloadHasher,
      options.fromAccount,
      options.toAccount,
      options.amountMinorUnits,
    );

    let record = this.phaseStatusTable.get(options.transactionId);
    if (record) {
      if (record.payloadSha256 !== payloadSha256) {
        return { ok: false, reason: 'IDEMPOTENCY_PAYLOAD_MISMATCH' };
      }
      if (record.outOfOrderFlag || record.secondPhase === 'CANCEL') {
        return { ok: false, reason: 'OUT_OF_ORDER_CANCEL_TOMBSTONE' };
      }
      if (record.tryStatus === 'SUCCEEDED') {
        return { ok: true };
      }
      if (record.tryStatus === 'FAILED') {
        return { ok: false, reason: 'TRY_ALREADY_FAILED' };
      }
    } else {
      record = {
        transactionId: options.transactionId,
        fromAccount: options.fromAccount,
        toAccount: options.toAccount,
        amountMinorUnits: options.amountMinorUnits,
        payloadSha256,
        tryStatus: 'NOT_SENT',
        secondPhase: 'NONE',
        secondPhaseStatus: 'NOT_SENT',
        outOfOrderFlag: false,
      };
      this.phaseStatusTable.set(options.transactionId, record);
    }

    if (options.unsafeCreditReceiverFirstBug) {
      const receiverBal = this.getBalance(options.toAccount);
      this.balances.set(options.toAccount, receiverBal + options.amountMinorUnits);
      record.tryStatus = 'SUCCEEDED';
      return { ok: true };
    }

    const senderBal = this.getBalance(options.fromAccount);
    if (senderBal < options.amountMinorUnits) {
      record.tryStatus = 'FAILED';
      return { ok: false, reason: 'INSUFFICIENT_FUNDS' };
    }

    this.balances.set(options.fromAccount, senderBal - options.amountMinorUnits);
    record.tryStatus = 'SUCCEEDED';
    return { ok: true };
  }

  confirmPhase(transactionId: string): { ok: boolean; reason?: string } {
    const record = this.phaseStatusTable.get(transactionId);
    if (!record) {
      return { ok: false, reason: 'TRY_NOT_FOUND' };
    }
    if (record.tryStatus !== 'SUCCEEDED') {
      return { ok: false, reason: 'TRY_NOT_SUCCEEDED' };
    }
    if (record.secondPhase === 'CONFIRM' && record.secondPhaseStatus === 'COMPLETED') {
      return { ok: true };
    }
    if (record.secondPhase === 'CANCEL') {
      return { ok: false, reason: 'ALREADY_CANCELLED' };
    }

    const receiverBal = this.getBalance(record.toAccount);
    this.balances.set(record.toAccount, receiverBal + record.amountMinorUnits);
    record.secondPhase = 'CONFIRM';
    record.secondPhaseStatus = 'COMPLETED';
    return { ok: true };
  }

  cancelPhase(options: {
    transactionId: string;
    fromAccount: string;
    toAccount: string;
    amountMinorUnits: bigint;
  }): { ok: boolean; outOfOrderTombstoned: boolean; reason?: string } {
    const payloadSha256 = hashTransfer(
      this.payloadHasher,
      options.fromAccount,
      options.toAccount,
      options.amountMinorUnits,
    );
    let record = this.phaseStatusTable.get(options.transactionId);
    if (!record) {
      record = {
        transactionId: options.transactionId,
        fromAccount: options.fromAccount,
        toAccount: options.toAccount,
        amountMinorUnits: options.amountMinorUnits,
        payloadSha256,
        tryStatus: 'NOT_SENT',
        secondPhase: 'CANCEL',
        secondPhaseStatus: 'COMPLETED',
        outOfOrderFlag: true,
      };
      this.phaseStatusTable.set(options.transactionId, record);
      return { ok: true, outOfOrderTombstoned: true };
    }

    if (record.payloadSha256 !== payloadSha256) {
      return { ok: false, outOfOrderTombstoned: false, reason: 'IDEMPOTENCY_PAYLOAD_MISMATCH' };
    }
    if (record.secondPhase === 'CONFIRM') {
      return { ok: false, outOfOrderTombstoned: false, reason: 'ALREADY_CONFIRMED' };
    }
    if (record.secondPhase === 'CANCEL' && record.secondPhaseStatus === 'COMPLETED') {
      return { ok: true, outOfOrderTombstoned: record.outOfOrderFlag };
    }

    if (record.tryStatus === 'SUCCEEDED') {
      const senderBal = this.getBalance(record.fromAccount);
      this.balances.set(record.fromAccount, senderBal + record.amountMinorUnits);
    } else if (record.tryStatus === 'NOT_SENT') {
      record.outOfOrderFlag = true;
    }

    record.secondPhase = 'CANCEL';
    record.secondPhaseStatus = 'COMPLETED';
    return { ok: true, outOfOrderTombstoned: record.outOfOrderFlag };
  }
}

export interface WalletEvent {
  readonly seq: number;
  readonly transactionId: string;
  readonly payloadSha256: string;
  readonly accountId: string;
  readonly deltaMinorUnits: bigint;
}

export interface WalletSnapshot {
  readonly lastAppliedSeq: number;
  readonly balances: ReadonlyMap<string, bigint>;
  readonly appliedTxHashes: ReadonlyMap<string, string>;
}

export class EventSourcedWalletMachineCore {
  private readonly eventLog: WalletEvent[] = [];
  private readonly state = new Map<string, bigint>();
  private readonly appliedTxHashes = new Map<string, string>();
  private readonly payloadHasher: PayloadHasher;

  constructor(payloadHasher: PayloadHasher = identityHasher) {
    this.payloadHasher = payloadHasher;
  }

  seedAccount(accountId: string, amountMinorUnits: bigint): WalletEvent {
    if (amountMinorUnits < 0n) throw new RangeError('Initial seed cannot be negative');
    const txId = `\0seed:${accountId}:${this.eventLog.length + 1}`;
    const hash = hashTransfer(this.payloadHasher, '__genesis__', accountId, amountMinorUnits);
    const ev = this.appendAndApplyEvent(txId, hash, accountId, amountMinorUnits);
    this.appliedTxHashes.set(txId, hash);
    return ev;
  }

  processTransferCommand(cmd: {
    transactionId: string;
    fromAccount: string;
    toAccount: string;
    amountMinorUnits: bigint;
  }): { ok: boolean; eventsEmitted: number; events: readonly WalletEvent[]; reason?: string } {
    const payloadSha256 = hashTransfer(
      this.payloadHasher,
      cmd.fromAccount,
      cmd.toAccount,
      cmd.amountMinorUnits,
    );
    const existingHash = this.appliedTxHashes.get(cmd.transactionId);
    if (existingHash !== undefined) {
      if (existingHash !== payloadSha256) {
        return {
          ok: false,
          eventsEmitted: 0,
          events: [],
          reason: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
        };
      }
      return { ok: true, eventsEmitted: 0, events: [] };
    }
    if (cmd.amountMinorUnits <= 0n || cmd.fromAccount === cmd.toAccount) {
      return { ok: false, eventsEmitted: 0, events: [], reason: 'INVALID_COMMAND' };
    }
    const senderBal = this.getBalance(cmd.fromAccount);
    if (senderBal < cmd.amountMinorUnits) {
      return { ok: false, eventsEmitted: 0, events: [], reason: 'INSUFFICIENT_FUNDS' };
    }

    const ev1 = this.appendAndApplyEvent(
      cmd.transactionId,
      payloadSha256,
      cmd.fromAccount,
      -cmd.amountMinorUnits,
    );
    const ev2 = this.appendAndApplyEvent(
      cmd.transactionId,
      payloadSha256,
      cmd.toAccount,
      cmd.amountMinorUnits,
    );
    this.appliedTxHashes.set(cmd.transactionId, payloadSha256);
    return { ok: true, eventsEmitted: 2, events: [ev1, ev2] };
  }

  processShardLegCommand(cmd: {
    legTransactionId: string;
    payloadSha256: string;
    accountId: string;
    deltaMinorUnits: bigint;
  }): { ok: boolean; event?: WalletEvent; reason?: string } {
    const existingHash = this.appliedTxHashes.get(cmd.legTransactionId);
    if (existingHash !== undefined) {
      if (existingHash !== cmd.payloadSha256) {
        return { ok: false, reason: 'IDEMPOTENCY_PAYLOAD_MISMATCH' };
      }
      return { ok: true };
    }
    if (cmd.deltaMinorUnits === 0n) {
      return { ok: false, reason: 'ZERO_DELTA' };
    }
    const currentBal = this.getBalance(cmd.accountId);
    if (cmd.deltaMinorUnits < 0n && currentBal + cmd.deltaMinorUnits < 0n) {
      return { ok: false, reason: 'INSUFFICIENT_FUNDS' };
    }
    const ev = this.appendAndApplyEvent(
      cmd.legTransactionId,
      cmd.payloadSha256,
      cmd.accountId,
      cmd.deltaMinorUnits,
    );
    this.appliedTxHashes.set(cmd.legTransactionId, cmd.payloadSha256);
    return { ok: true, event: ev };
  }

  applyReplicatedEvents(events: readonly WalletEvent[]): void {
    for (const ev of events) {
      if (ev.seq <= this.eventLog.length) continue;
      if (ev.seq !== this.eventLog.length + 1) {
        throw new Error(`Missing events between ${this.eventLog.length} and ${ev.seq}`);
      }
      this.eventLog.push(ev);
      this.state.set(ev.accountId, ev.deltaMinorUnits);
      this.appliedTxHashes.set(ev.transactionId, ev.payloadSha256);
    }
  }

  private appendAndApplyEvent(
    transactionId: string,
    payloadSha256: string,
    accountId: string,
    deltaMinorUnits: bigint,
  ): WalletEvent {
    const ev: WalletEvent = {
      seq: this.eventLog.length + 1,
      transactionId,
      payloadSha256,
      accountId,
      deltaMinorUnits,
    };
    this.eventLog.push(ev);
    this.state.set(accountId, this.getBalance(accountId) + deltaMinorUnits);
    return ev;
  }

  getBalance(accountId: string): bigint {
    return this.state.get(accountId) ?? 0n;
  }

  getAllBalances(): ReadonlyMap<string, bigint> {
    return new Map(this.state);
  }

  getEvents(): readonly WalletEvent[] {
    return this.eventLog;
  }

  getBalanceAtSeq(accountId: string, upToSeq: number): bigint {
    let bal = 0n;
    for (const ev of this.eventLog) {
      if (ev.seq > upToSeq) break;
      if (ev.accountId === accountId) {
        bal += ev.deltaMinorUnits;
      }
    }
    return bal;
  }

  takeSnapshot(): WalletSnapshot {
    return {
      lastAppliedSeq: this.eventLog.length,
      balances: new Map(this.state),
      appliedTxHashes: new Map(this.appliedTxHashes),
    };
  }

  static restoreFromSnapshotAndTail(
    snapshot: WalletSnapshot,
    fullEventLog: readonly WalletEvent[],
  ): Map<string, bigint> {
    const restored = new Map<string, bigint>(snapshot.balances);
    for (const ev of fullEventLog) {
      if (ev.seq <= snapshot.lastAppliedSeq) continue;
      restored.set(ev.accountId, (restored.get(ev.accountId) ?? 0n) + ev.deltaMinorUnits);
    }
    return restored;
  }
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
      follower.machine.applyReplicatedEvents([leg1.event]);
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
