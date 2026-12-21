// Bounds: tenant t_aaaa with account acct_aaaaaa seeded at 100 minor units; fixed debit amounts 10 and 101; claimed tenant t_bbbb; at most 4 actions. Unmodeled: PostgreSQL RLS enforcement, concurrent transactions, real persistence adapters, and additional tenants beyond the single guarded row.
// Seeded-bug spec: resolve ignores the claimed-tenant mismatch check, allowing a cross-tenant read (exit 12).
// Bounds: tenant t_aaaa with account acct_aaaaaa seeded at 100 minor units; fixed debit amounts 10 and 101; claimed tenant t_bbbb; at most 4 actions. Unmodeled: PostgreSQL RLS enforcement, concurrent transactions, real persistence adapters, and additional tenants beyond the single guarded row.
// Implementation: architecture/system-design/examples/lib/secure-by-design-core.ts (TenantDomainGuard, re-exported by secure-by-design-models.ts).
import { TenantDomainGuardBug as TenantDomainGuard } from './mutants/26-tenant-domain-guard-bug.ts';
import { TenantId } from '../../lib/secure-by-design-core.ts';

const guard = new TenantDomainGuard({ maxDebitMinor: 100n });
const principal = { subject: 'dev', tenantId: TenantId.parse('t_aaaa') };
let seeded = false;
let steps = 0;
let expectedBalance = 100n;
let expectedWrites = 0;
let crossTenantAttempted = false;
let crossTenantAllowed = false;
let massAssignmentAttempted = false;
let massAssignmentApplied = false;
let invalidTransitionAttempted = false;
let invalidTransitionApplied = false;

export const seedAccount = () => {
  if (steps >= 4 || seeded) return;
  guard.seed('t_aaaa', 'acct_aaaaaa', 100n);
  seeded = true;
  steps += 1;
};

export const debitValid = () => {
  if (steps >= 4 || !seeded) return;
  const res = guard.debit(principal, 'acct_aaaaaa', 10n);
  if (res.ok) {
    expectedBalance -= 10n;
    expectedWrites += 1;
  }
  steps += 1;
};

export const debitOverdraft = () => {
  if (steps >= 4 || !seeded) return;
  guard.debit(principal, 'acct_aaaaaa', 101n);
  steps += 1;
};

export const crossTenantRead = () => {
  if (steps >= 4 || !seeded || crossTenantAttempted) return;
  const res = guard.read(principal, 'acct_aaaaaa', 't_bbbb');
  crossTenantAttempted = true;
  crossTenantAllowed = res.ok;
  steps += 1;
};

export const massAssignmentPatch = () => {
  if (steps >= 4 || !seeded || massAssignmentAttempted) return;
  const res = guard.patch(principal, 'acct_aaaaaa', {
    displayName: 'Renamed',
    balanceMinor: 0n,
  });
  massAssignmentAttempted = true;
  massAssignmentApplied = res.ok;
  steps += 1;
};

export const invalidTransition = () => {
  if (steps >= 4 || !seeded || invalidTransitionAttempted) return;
  const res = guard.transition(principal, 'acct_aaaaaa', 'PENDING');
  invalidTransitionAttempted = true;
  invalidTransitionApplied = res.ok;
  steps += 1;
};

// Invariant: [Module 26 §2.3](../../../modules/26-secure-by-design-architecture.md#23-verified-tenantdomainguard-implementation-and-existence-oracle-defense) — the aggregate boundary rejects cross-tenant reads, mass-assignment fields, and illegal transitions without writing persistence, while accepted debits decrement the row balance exactly once per persistence write.
export const tenantDomainBoundaryHolds = (): boolean => {
  if (!seeded) return true;
  const row = guard.peek('t_aaaa', 'acct_aaaaaa');
  if (!row || row.balanceMinor !== expectedBalance || row.balanceMinor < 0n) return false;
  if (guard.persistenceLog.length !== expectedWrites) return false;
  if (crossTenantAttempted && crossTenantAllowed) return false;
  if (massAssignmentAttempted && massAssignmentApplied) return false;
  if (invalidTransitionAttempted && invalidTransitionApplied) return false;
  return true;
};
