// Faithful copy of UpiPaymentSwitch from architecture/system-design/examples/lib/case-studies-iv-models.ts
// with one seeded bug: reconcile() reverses the debit even when beneficiaryCredited is true.
export type UpiTxnStatus = 'SUCCESS' | 'FAILED' | 'PENDING_CREDIT' | 'REVERSED';

export interface UpiTxnRecord {
  readonly txnId: string;
  readonly payerVpa: string;
  readonly payeeVpa: string;
  readonly amountMinor: bigint;
  status: UpiTxnStatus;
}

export interface UpiFaultInjection {
  readonly remitterDecline?: boolean;
  readonly beneficiaryTimeout?: boolean;
  readonly beneficiaryActualCreditOnTimeout?: boolean;
}

export class UpiPaymentSwitch {
  readonly balances = new Map<string, bigint>();
  readonly txns = new Map<string, UpiTxnRecord>();
  private readonly beneficiaryLedger = new Map<string, boolean>();

  constructor(initialAccounts: Readonly<Record<string, bigint>>) {
    for (const [vpa, bal] of Object.entries(initialAccounts)) {
      this.balances.set(vpa, bal);
    }
  }

  totalMoney(): bigint {
    let sum = 0n;
    for (const bal of this.balances.values()) sum += bal;
    return sum;
  }

  initiatePay(
    txnId: string,
    payerVpa: string,
    payeeVpa: string,
    amountMinor: bigint,
    fault: UpiFaultInjection = {},
  ): UpiTxnRecord {
    if (amountMinor <= 0n) throw new RangeError('amountMinor must be positive');
    if (payerVpa === payeeVpa) throw new RangeError('payer and payee must differ');
    if (!this.balances.has(payerVpa) || !this.balances.has(payeeVpa)) {
      throw new Error('Unknown VPA');
    }

    const existing = this.txns.get(txnId);
    if (existing) {
      if (
        existing.payerVpa !== payerVpa ||
        existing.payeeVpa !== payeeVpa ||
        existing.amountMinor !== amountMinor
      ) {
        throw new Error(`Idempotency conflict on txnId ${txnId}`);
      }
      return existing;
    }

    const payerBal = this.balances.get(payerVpa)!;
    if (fault.remitterDecline || payerBal < amountMinor) {
      const failed: UpiTxnRecord = { txnId, payerVpa, payeeVpa, amountMinor, status: 'FAILED' };
      this.txns.set(txnId, failed);
      return failed;
    }

    this.balances.set(payerVpa, payerBal - amountMinor);

    if (fault.beneficiaryTimeout) {
      if (fault.beneficiaryActualCreditOnTimeout) {
        this.balances.set(payeeVpa, this.balances.get(payeeVpa)! + amountMinor);
        this.beneficiaryLedger.set(txnId, true);
      } else {
        this.beneficiaryLedger.set(txnId, false);
      }
      const pending: UpiTxnRecord = {
        txnId,
        payerVpa,
        payeeVpa,
        amountMinor,
        status: 'PENDING_CREDIT',
      };
      this.txns.set(txnId, pending);
      return pending;
    }

    this.balances.set(payeeVpa, this.balances.get(payeeVpa)! + amountMinor);
    this.beneficiaryLedger.set(txnId, true);
    const ok: UpiTxnRecord = { txnId, payerVpa, payeeVpa, amountMinor, status: 'SUCCESS' };
    this.txns.set(txnId, ok);
    return ok;
  }

  reconcile(txnId: string): UpiTxnRecord {
    const rec = this.txns.get(txnId);
    if (!rec) throw new Error(`Unknown txnId ${txnId}`);
    if (rec.status !== 'PENDING_CREDIT') return rec;

    // Seeded bug: always reverses debit even when beneficiary already credited the payee.
    this.balances.set(rec.payerVpa, this.balances.get(rec.payerVpa)! + rec.amountMinor);
    rec.status = 'REVERSED';
    return rec;
  }
}
