// Faithful copy of DoubleEntryLedger from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: postJournalEntry omits the debitSum !== creditSum balance check.
export class UnbalancedJournalError extends Error {
  constructor(debits: number, credits: number) {
    super(`Journal entry is unbalanced: debits=${debits} !== credits=${credits}`);
    this.name = 'UnbalancedJournalError';
  }
}

export class InvalidMinorUnitError extends Error {
  constructor(amount: number) {
    super(`Invalid minor unit amount: ${amount} (must be positive safe integer)`);
    this.name = 'InvalidMinorUnitError';
  }
}

export interface JournalPosting {
  accountId: string;
  side: 'DEBIT' | 'CREDIT';
  amountMinor: number;
}

export interface CommittedJournal {
  entryId: string;
  postings: JournalPosting[];
  debitSum: number;
  creditSum: number;
}

export class DoubleEntryLedger {
  private readonly journals = new Map<string, CommittedJournal>();
  private readonly balances = new Map<string, number>();

  postJournalEntry(entryId: string, postings: JournalPosting[]): CommittedJournal {
    const existing = this.journals.get(entryId);
    if (existing) {
      return existing;
    }
    if (postings.length < 2) {
      throw new Error('Journal entry requires at least two postings');
    }

    let debitSum = 0;
    let creditSum = 0;
    for (const p of postings) {
      if (!Number.isSafeInteger(p.amountMinor) || p.amountMinor <= 0) {
        throw new InvalidMinorUnitError(p.amountMinor);
      }
      if (p.side === 'DEBIT') {
        debitSum += p.amountMinor;
      } else {
        creditSum += p.amountMinor;
      }
    }

    // Seeded bug: commits unbalanced journal entries without checking debitSum === creditSum.

    for (const p of postings) {
      const cur = this.balances.get(p.accountId) ?? 0;
      const delta = p.side === 'DEBIT' ? p.amountMinor : -p.amountMinor;
      this.balances.set(p.accountId, cur + delta);
    }

    const committed: CommittedJournal = {
      entryId,
      postings: postings.map((p) => ({ ...p })),
      debitSum,
      creditSum,
    };
    this.journals.set(entryId, committed);
    return committed;
  }

  totalDebits(): number {
    let sum = 0;
    for (const j of this.journals.values()) {
      sum += j.debitSum;
    }
    return sum;
  }

  totalCredits(): number {
    let sum = 0;
    for (const j of this.journals.values()) {
      sum += j.creditSum;
    }
    return sum;
  }

  netLedgerSum(): number {
    let sum = 0;
    for (const b of this.balances.values()) {
      sum += b;
    }
    return sum;
  }

  getJournals(): CommittedJournal[] {
    return [...this.journals.values()];
  }
}
