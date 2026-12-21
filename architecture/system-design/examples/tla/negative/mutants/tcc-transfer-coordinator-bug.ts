// Faithful copy of TccTransferCoordinatorCore from architecture/system-design/examples/lib/24-wallet-core.ts
// with one seeded bug: cancelPhase omits the ALREADY_CONFIRMED guard.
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
    // Seeded bug: omits record.secondPhase === 'CONFIRM' rejection, refunding after commit.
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
