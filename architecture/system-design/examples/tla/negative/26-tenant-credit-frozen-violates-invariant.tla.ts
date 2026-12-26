// Seeded-bug spec: a frozen account gets a credit (exit 12).
// Bounds: two tenants whose accounts have the same id and are 10 units below the highest balance, credits of 10 units, one tenant can freeze its account, at most 4 actions.
// Unmodeled: credits that run at the same time, row level security in the database, and closed accounts.
// Implementation: architecture/system-design/examples/lib/secure-by-design-core.ts (TenantDomainGuard).
import {
  MAX_BALANCE_MINOR,
  TenantDomainGuard,
  TenantId,
} from './mutants/tenant-credits-frozen-account.ts';

const start = MAX_BALANCE_MINOR - 10n;
let guard = new TenantDomainGuard({ maxDebitMinor: 100n });
guard.seed('t_aaaa', 'acct_aaaaaa', start);
guard.seed('t_bbbb', 'acct_aaaaaa', start);
const a = { subject: 'dev', tenantId: TenantId.parse('t_aaaa') };
const b = { subject: 'dev', tenantId: TenantId.parse('t_bbbb') };
let frozen = false;
let creditedA = false;
let creditedB = false;
let steps = 0;

export const credit = (tenant: 'a' | 'b') => {
  if (steps >= 4) return;
  steps += 1;
  guard.credit(tenant === 'a' ? a : b, 'acct_aaaaaa', 10n);
  if (tenant === 'b') creditedB = true;
  else if (!frozen) creditedA = true;
};

export const toggleFreeze = () => {
  if (steps >= 4) return;
  steps += 1;
  frozen = !frozen;
  guard.transition(a, 'acct_aaaaaa', frozen ? 'FROZEN' : 'ACTIVE');
};

// Invariant: [Module 26 §2.3](../../../modules/26-secure-by-design-architecture.md#23-verified-tenantdomainguard-implementation-and-existence-oracle-defense)
// A credit changes only the account of the caller, only while it is active, and never above the highest balance.
export const creditStaysInsideTheRules = (): boolean =>
  guard.peek('t_aaaa', 'acct_aaaaaa')!.balanceMinor === (creditedA ? MAX_BALANCE_MINOR : start) &&
  guard.peek('t_bbbb', 'acct_aaaaaa')!.balanceMinor === (creditedB ? MAX_BALANCE_MINOR : start);
