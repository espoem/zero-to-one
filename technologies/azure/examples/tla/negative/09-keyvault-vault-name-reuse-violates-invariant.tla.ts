// Seeded-bug spec: a new vault gets the secrets of the deleted vault (exit 12).
// Bounds: one vault with one secret, with and without purge protection, retention of 90 days, times on day 0, 1 and 91, at most 5 steps.
// Unmodeled: soft-deleted secrets (see 09-keyvault-soft-delete), a name that another tenant uses, and access rights for recover and purge.
// Implementation: technologies/azure/examples/lib/azure-state.ts (SoftDeleteKeyVault).
import { SoftDeleteKeyVault } from './mutants/09-keyvault-name-reuse-bug.ts';

const DAY = 24 * 60 * 60 * 1000;
let isProtected = true;
let vault = new SoftDeleteKeyVault({ retentionDays: 90, purgeProtection: true });
vault.setSecret('api-key', 'old');
let steps = 0;
let isNewVault = false;
let deletedForGood = false;

export const withoutPurgeProtection = () => {
  if (steps > 0) return;
  isProtected = false;
  vault = new SoftDeleteKeyVault({ retentionDays: 90, purgeProtection: false });
  vault.setSecret('api-key', 'old');
};

export const deleteVault = () => {
  if (steps >= 5 || vault.vaultState !== 'live') return;
  steps += 1;
  vault.deleteVault(0);
};

export const recreate = (day: 1 | 91) => {
  if (steps >= 5) return;
  steps += 1;
  if (vault.recreateVault(day * DAY).status === 201) isNewVault = true;
};

export const recover = (day: 1 | 91) => {
  if (steps >= 5) return;
  steps += 1;
  vault.recoverVault(day * DAY);
};

export const purge = () => {
  if (steps >= 5) return;
  steps += 1;
  if (vault.purgeVault().status === 200) deletedForGood = true;
};

// Invariant: [Module 09 §1.3](../../../modules/09-security-monitoring-and-bcdr.md#13-soft-delete-and-purge-protection-the-iac-recreate-lockout)
// A new vault with the same name never contains the secrets of the deleted one.
export const newVaultStartsEmpty = (): boolean =>
  !isNewVault || vault.getSecret('api-key').status === 404;

// Invariant: [Module 09 §1.3](../../../modules/09-security-monitoring-and-bcdr.md#13-soft-delete-and-purge-protection-the-iac-recreate-lockout)
// A vault that is deleted or removed for good gives no secret to anybody.
export const onlyALiveVaultAnswers = (): boolean =>
  vault.vaultState === 'live' || vault.getSecret('api-key').code === 'VaultNotFound';

// Invariant: [Module 09 §1.3](../../../modules/09-security-monitoring-and-bcdr.md#13-soft-delete-and-purge-protection-the-iac-recreate-lockout)
// Nobody can purge a vault with purge protection.
export const protectedVaultIsNeverPurged = (): boolean => !isProtected || !deletedForGood;
