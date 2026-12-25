/**
 * Module 09: account recovery with issued and saved codes (NIST SP 800-63B-4 §4.2).
 * Code generation, hashing and time are injected, so the same transitions run with
 * CSPRNG codes and Argon2id in the tests and with short deterministic codes in TLA-ts.
 * Throttling of `requestCode` and `recover` belongs to the caller (Module 03 §4).
 */
export type MaxAssurance = 'aal1' | 'aal2';
export type Channel = 'email' | 'text';

/** Upper bounds for issued codes from SP 800-63B-4 §4.2.1.2. A service may choose less. */
export const ISSUED_CODE_MAX_AGE_MS: Record<Channel, number> = {
  email: 24 * 60 * 60 * 1000,
  text: 10 * 60 * 1000,
};

export const GENERIC_REQUEST_REPLY = 'If the account exists, we sent a recovery code.';

export interface CodeVault {
  newCode: () => string;
  seal: (code: string) => string;
  matches: (code: string, sealed: string) => boolean;
}

export interface RecoveryProofs {
  savedCode?: string;
  issuedCode?: string;
  /** The caller has just verified a remaining single-factor authenticator, such as the password. */
  boundAuthenticator?: boolean;
}

export type RecoveryResult = { ok: true; newSavedCode: string } | { ok: false };

interface Account {
  maxAssurance: MaxAssurance;
  sealedSavedCode: string;
  issued: { sealed: string; expiresAt: number } | null;
  sessionEpoch: number;
}

export class AccountRecovery {
  private accounts = new Map<string, Account>();

  private readonly vault: CodeVault;
  private readonly decoy: string;

  constructor(vault: CodeVault) {
    this.vault = vault;
    this.decoy = vault.seal(vault.newCode());
  }

  /** Returns the saved recovery code. It is shown once; only its hash is stored. */
  enroll(accountId: string, maxAssurance: MaxAssurance): string {
    if (this.accounts.has(accountId)) throw new Error('the account is already enrolled');
    const savedCode = this.vault.newCode();
    this.accounts.set(accountId, {
      maxAssurance,
      sealedSavedCode: this.vault.seal(savedCode),
      issued: null,
      sessionEpoch: 0,
    });
    return savedCode;
  }

  /** `reply` goes to the requester. `delivery` goes only to the recovery address on file. */
  requestCode(
    accountId: string,
    channel: Channel,
    now: number,
  ): { reply: string; delivery: string | null } {
    const code = this.vault.newCode();
    const sealed = this.vault.seal(code);
    const account = this.accounts.get(accountId);
    if (!account) return { reply: GENERIC_REQUEST_REPLY, delivery: null };
    account.issued = { sealed, expiresAt: now + ISSUED_CODE_MAX_AGE_MS[channel] };
    return { reply: GENERIC_REQUEST_REPLY, delivery: code };
  }

  /** Checks all proofs and consumes them in one step. Every failure gives the same result. */
  recover(accountId: string, proofs: RecoveryProofs, now: number): RecoveryResult {
    const account = this.accounts.get(accountId);
    const issued = account?.issued ?? null;
    let validCodes = 0;
    let anyInvalid = false;

    if (proofs.savedCode !== undefined) {
      const sealed = account?.sealedSavedCode ?? this.decoy;
      if (this.vault.matches(proofs.savedCode, sealed)) validCodes += 1;
      else anyInvalid = true;
    }
    if (proofs.issuedCode !== undefined) {
      const matched = this.vault.matches(proofs.issuedCode, issued?.sealed ?? this.decoy);
      if (matched && issued !== null && now < issued.expiresAt) validCodes += 1;
      else anyInvalid = true;
    }

    if (!account || anyInvalid) return { ok: false };
    const enough =
      account.maxAssurance === 'aal1'
        ? validCodes >= 1
        : validCodes === 2 || (validCodes === 1 && proofs.boundAuthenticator === true);
    if (!enough) return { ok: false };

    const newSavedCode = this.vault.newCode();
    account.sealedSavedCode = this.vault.seal(newSavedCode);
    // seeded bug: the issued code stays valid after a completed recovery
    account.sessionEpoch += 1;
    return { ok: true, newSavedCode };
  }

  /** A session stores the epoch from its sign-in. Recovery ends all older sessions. */
  sessionEpoch(accountId: string): number | null {
    return this.accounts.get(accountId)?.sessionEpoch ?? null;
  }
}
