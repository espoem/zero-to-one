// Seeded-bug spec: mutant ignores purge protection, violating retentionInvariantsHold (exit 12).
// Bounds: one secret ('api-key'), retentionDays 90, purgeProtection true, recovery times {1 day, 91 days}, at most 4 steps. Unmodeled: vault-level collisions beyond purge protection, immutability policies, and access-policy versus RBAC authorization.
// Implementation: technologies/azure/examples/lib/azure-state.ts (SoftDeleteKeyVault).
import { SoftDeleteKeyVaultBug as SoftDeleteKeyVault } from './mutants/09-keyvault-soft-delete-bug.ts';

let vault = new SoftDeleteKeyVault({ retentionDays: 90, purgeProtection: true });
let steps = 0;
let purgeSucceeded = false;
let lateRecovered = false;

export const putSecret = () => {
  if (steps >= 4) return;
  const result = vault.setSecret('api-key', 'v1');
  if (result.status !== 200) return;
  steps += 1;
};

export const deleteSecret = () => {
  if (steps >= 4) return;
  const result = vault.deleteSecret('api-key', 0);
  if (result.status !== 200) return;
  steps += 1;
};

export const purgeSecret = () => {
  if (steps >= 4) return;
  const result = vault.purgeSecret('api-key');
  if (result.status === 200) purgeSucceeded = true;
  steps += 1;
};

export const recoverSecret = (when: 'fresh' | 'late') => {
  if (steps >= 4) return;
  const nowMs = when === 'fresh' ? 86_400_000 : 91 * 86_400_000;
  const result = vault.recoverSecret('api-key', nowMs);
  if (result.status === 200 && when === 'late') lateRecovered = true;
  steps += 1;
};

// Invariant: [Module 09 §1.3](../../../modules/09-security-monitoring-and-bcdr.md#13-soft-delete-and-purge-protection-the-iac-recreate-lockout) — purge protection blocks purging a soft-deleted secret, and recovery succeeds only inside the retention window.
export const retentionInvariantsHold = (): boolean => !purgeSucceeded && !lateRecovered;
