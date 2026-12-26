// Faithful copy of EventSourcedWalletMachineCore from architecture/system-design/examples/lib/24-wallet-core.ts
// with one seeded bug: processTransferCommand skips the idempotency check.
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
    // Seeded bug: omits existingHash idempotency deduplication guard.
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
      this.state.set(ev.accountId, this.getBalance(ev.accountId) + ev.deltaMinorUnits);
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
