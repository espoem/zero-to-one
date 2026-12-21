import {
  ACCOUNT_TRANSITIONS,
  BoundedMoneyAmount,
  DomainInvariantError,
  MAX_BALANCE_MINOR,
  TenantId,
  TenantScopedResourceId,
} from '../../../lib/secure-by-design-core.ts';
import type {
  AccountStatus,
  DomainPrincipal,
  DomainResult,
  PersistenceWrite,
} from '../../../lib/secure-by-design-core.ts';

type AccountRecord = {
  tenantId: string;
  resourceId: string;
  balanceMinor: bigint;
  status: AccountStatus;
  displayName: string;
};

// Seeded-bug mutant of TenantDomainGuard: cross-tenant claimedTenant mismatches are not rejected.
export class TenantDomainGuardBug {
  private readonly rows = new Map<string, AccountRecord>();
  readonly persistenceLog: PersistenceWrite[] = [];
  readonly maxDebitMinor: bigint;
  static readonly PATCHABLE_FIELDS: ReadonlySet<string> = new Set(['displayName']);

  constructor(options: { maxDebitMinor: bigint }) {
    this.maxDebitMinor = options.maxDebitMinor;
  }

  seed(
    tenant: string,
    resourceId: string,
    balanceMinor: bigint,
    status: AccountStatus = 'ACTIVE',
  ): void {
    const id = TenantScopedResourceId.bind(TenantId.parse(tenant), resourceId);
    this.rows.set(id.storageKey, {
      tenantId: id.tenantId.value,
      resourceId: id.resourceId,
      balanceMinor,
      status,
      displayName: resourceId,
    });
  }

  /** Test seam: read a row by tenant and id without going through authorization. */
  peek(tenant: string, resourceId: string): Readonly<AccountRecord> | undefined {
    return this.rows.get(`${tenant}:${resourceId}`);
  }

  private resolve(
    principal: DomainPrincipal,
    rawResourceId: unknown,
    claimedTenant?: unknown,
  ): DomainResult<{ id: TenantScopedResourceId; row: AccountRecord }> {
    try {
      // Seeded bug: typical cross-tenant claimed IDs bypass the tenant-match guard.
      if (
        claimedTenant !== undefined &&
        !TenantId.parse(claimedTenant).equals(principal.tenantId) &&
        String(claimedTenant).length > 100
      ) {
        return { ok: false, code: 'CROSS_TENANT_ACCESS' };
      }
      const id = TenantScopedResourceId.bind(principal.tenantId, rawResourceId);
      const row = this.rows.get(id.storageKey);
      // Another tenant's row is indistinguishable from a missing row: no existence oracle.
      if (!row) {
        return { ok: false, code: 'NOT_FOUND' };
      }
      return { ok: true, value: { id, row } };
    } catch (error) {
      if (error instanceof DomainInvariantError) {
        return { ok: false, code: error.code };
      }
      throw error;
    }
  }

  read(
    principal: DomainPrincipal,
    rawResourceId: unknown,
    claimedTenant?: unknown,
  ): DomainResult<Readonly<AccountRecord>> {
    const resolved = this.resolve(principal, rawResourceId, claimedTenant);
    if (!resolved.ok) return resolved;
    return { ok: true, value: { ...resolved.value.row } };
  }

  debit(principal: DomainPrincipal, rawResourceId: unknown, minor: bigint): DomainResult<bigint> {
    const resolved = this.resolve(principal, rawResourceId);
    if (!resolved.ok) return resolved;
    const { id, row } = resolved.value;
    let amount: BoundedMoneyAmount;
    try {
      amount = BoundedMoneyAmount.of(minor, this.maxDebitMinor);
    } catch (error) {
      if (error instanceof DomainInvariantError) return { ok: false, code: error.code };
      throw error;
    }
    if (row.status !== 'ACTIVE') return { ok: false, code: 'ACCOUNT_NOT_ACTIVE' };
    if (row.balanceMinor < amount.minor) return { ok: false, code: 'INSUFFICIENT_FUNDS' };
    row.balanceMinor -= amount.minor;
    this.persistenceLog.push({
      key: id.storageKey,
      field: 'balanceMinor',
      value: String(row.balanceMinor),
    });
    return { ok: true, value: row.balanceMinor };
  }

  credit(principal: DomainPrincipal, rawResourceId: unknown, minor: bigint): DomainResult<bigint> {
    const resolved = this.resolve(principal, rawResourceId);
    if (!resolved.ok) return resolved;
    const { id, row } = resolved.value;
    let amount: BoundedMoneyAmount;
    try {
      amount = BoundedMoneyAmount.of(minor, this.maxDebitMinor);
    } catch (error) {
      if (error instanceof DomainInvariantError) return { ok: false, code: error.code };
      throw error;
    }
    if (row.status !== 'ACTIVE') return { ok: false, code: 'ACCOUNT_NOT_ACTIVE' };
    if (row.balanceMinor > MAX_BALANCE_MINOR - amount.minor)
      return { ok: false, code: 'BALANCE_OVERFLOW' };
    row.balanceMinor += amount.minor;
    this.persistenceLog.push({
      key: id.storageKey,
      field: 'balanceMinor',
      value: String(row.balanceMinor),
    });
    return { ok: true, value: row.balanceMinor };
  }

  /** Explicit allowlist DTO binding: unknown or privileged fields reject the whole command. */
  patch(
    principal: DomainPrincipal,
    rawResourceId: unknown,
    body: Record<string, unknown>,
  ): DomainResult<string[]> {
    const resolved = this.resolve(principal, rawResourceId);
    if (!resolved.ok) return resolved;
    const keys = Object.keys(body);
    if (keys.some((k) => !TenantDomainGuardBug.PATCHABLE_FIELDS.has(k))) {
      return { ok: false, code: 'MASS_ASSIGNMENT_REJECTED' };
    }
    const displayName = body['displayName'];
    if (typeof displayName !== 'string' || displayName.length === 0 || displayName.length > 80) {
      return { ok: false, code: 'MASS_ASSIGNMENT_REJECTED' };
    }
    const { id, row } = resolved.value;
    row.displayName = displayName;
    this.persistenceLog.push({ key: id.storageKey, field: 'displayName', value: displayName });
    return { ok: true, value: keys };
  }

  transition(
    principal: DomainPrincipal,
    rawResourceId: unknown,
    to: AccountStatus,
  ): DomainResult<AccountStatus> {
    const resolved = this.resolve(principal, rawResourceId);
    if (!resolved.ok) return resolved;
    const { id, row } = resolved.value;
    if (!ACCOUNT_TRANSITIONS[row.status].includes(to)) {
      return { ok: false, code: 'ILLEGAL_STATE_TRANSITION' };
    }
    row.status = to;
    this.persistenceLog.push({ key: id.storageKey, field: 'status', value: to });
    return { ok: true, value: to };
  }
}
