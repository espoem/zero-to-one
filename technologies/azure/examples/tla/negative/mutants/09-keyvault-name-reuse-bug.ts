// Mutant: without purge protection, a new vault takes the name of the soft-deleted vault and gets its secrets.
export class SoftDeleteKeyVault {
  entries: {
    name: string;
    value: string;
    version: number;
    state: 'live' | 'deleted';
    deletedAtMs: number;
  }[] = [];
  vaultState: 'live' | 'deleted' | 'gone' = 'live';
  vaultDeletedAtMs = 0;
  retentionDays: number;
  purgeProtection: boolean;
  versionCounter = 0;

  constructor(options?: { retentionDays?: number; purgeProtection?: boolean }) {
    this.retentionDays =
      options !== undefined && options.retentionDays !== undefined ? options.retentionDays : 90;
    this.purgeProtection =
      options !== undefined && options.purgeProtection !== undefined
        ? options.purgeProtection
        : true;
  }

  setSecret(name: string, value: string): { status: number; version?: string; code?: string } {
    if (this.vaultState !== 'live') {
      return { status: 404, code: 'VaultNotFound' };
    }
    let index = -1;
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.name === name) index = i;
    }
    if (index !== -1 && this.entries[index]!.state === 'deleted') {
      return { status: 409, code: 'SecretSoftDeleted: recover or purge first' };
    }
    this.versionCounter += 1;
    if (index !== -1) {
      this.entries[index]!.value = value;
      this.entries[index]!.version = this.versionCounter;
      this.entries[index]!.state = 'live';
      this.entries[index]!.deletedAtMs = 0;
    } else {
      this.entries.push({
        name,
        value,
        version: this.versionCounter,
        state: 'live',
        deletedAtMs: 0,
      });
    }
    return { status: 200, version: 'v' + this.versionCounter };
  }

  getSecret(name: string): { status: number; value?: string; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'live') {
        return { status: 200, value: entry.value };
      }
    }
    return { status: 404, code: 'SecretNotFound' };
  }

  deleteSecret(name: string, nowMs: number): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'live') {
        entry.state = 'deleted';
        entry.deletedAtMs = nowMs;
        return { status: 200 };
      }
    }
    return { status: 404, code: 'SecretNotFound' };
  }

  recoverSecret(name: string, nowMs: number): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'deleted') {
        const ageDays = (nowMs - entry.deletedAtMs) / (24 * 60 * 60 * 1000);
        if (ageDays > this.retentionDays) {
          return { status: 410, code: 'RetentionExpired' };
        }
        entry.state = 'live';
        entry.deletedAtMs = 0;
        return { status: 200 };
      }
    }
    return { status: 404, code: 'NothingToRecover' };
  }

  purgeSecret(name: string): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    if (this.purgeProtection) {
      return { status: 409, code: 'PurgeProtectionEnabled' };
    }
    const kept: {
      name: string;
      value: string;
      version: number;
      state: 'live' | 'deleted';
      deletedAtMs: number;
    }[] = [];
    let removed = false;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'deleted' && !removed) {
        removed = true;
      } else {
        kept.push(entry);
      }
    }
    if (!removed) return { status: 404, code: 'NothingToPurge' };
    this.entries = kept;
    return { status: 200 };
  }

  deleteVault(nowMs: number): { status: number } {
    if (this.vaultState !== 'live') return { status: 404 };
    this.vaultState = 'deleted';
    this.vaultDeletedAtMs = nowMs;
    return { status: 200 };
  }

  /** After the retention window the platform removes the vault and its secrets. */
  private expireVault(nowMs: number): void {
    const ageDays = (nowMs - this.vaultDeletedAtMs) / (24 * 60 * 60 * 1000);
    if (this.vaultState === 'deleted' && ageDays > this.retentionDays) this.removeVault();
  }

  private removeVault(): void {
    this.vaultState = 'gone';
    this.entries = [];
  }

  /** The soft-deleted vault owns its name, with and without purge protection. */
  recreateVault(nowMs: number): { status: number; code: string } {
    this.expireVault(nowMs);
    if (this.vaultState === 'live' || (this.vaultState === 'deleted' && this.purgeProtection)) {
      return {
        status: 409,
        code: 'VaultAlreadyExists: recover it, or purge it if this is allowed',
      };
    }
    this.vaultState = 'live';
    return { status: 201, code: 'Created' };
  }

  purgeVault(): { status: number; code: string } {
    if (this.vaultState !== 'deleted') return { status: 404, code: 'NothingToPurge' };
    if (this.purgeProtection) return { status: 409, code: 'PurgeProtectionEnabled' };
    this.removeVault();
    return { status: 200, code: 'Purged' };
  }

  recoverVault(nowMs: number): { status: number; code: string } {
    this.expireVault(nowMs);
    if (this.vaultState !== 'deleted') {
      return { status: 404, code: 'NothingToRecover' };
    }
    this.vaultState = 'live';
    return { status: 200, code: 'Recovered' };
  }
}
