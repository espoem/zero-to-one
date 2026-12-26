// Faithful copy from architecture/system-design/examples/lib/secure-by-design-core.ts
// with one seeded bug: a credit does not ask whether the account is active.
export type DomainErrorCode =
  | 'INVALID_TENANT_ID'
  | 'INVALID_RESOURCE_ID'
  | 'CROSS_TENANT_ACCESS'
  | 'NOT_FOUND'
  | 'NON_POSITIVE_AMOUNT'
  | 'AMOUNT_EXCEEDS_LIMIT'
  | 'INSUFFICIENT_FUNDS'
  | 'BALANCE_OVERFLOW'
  | 'ACCOUNT_NOT_ACTIVE'
  | 'INVALID_EMAIL'
  | 'EMAIL_NOT_VERIFIED'
  | 'MASS_ASSIGNMENT_REJECTED'
  | 'ILLEGAL_STATE_TRANSITION';

export class DomainInvariantError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'DomainInvariantError';
    this.code = code;
  }
}

export type DomainResult<T> = { ok: true; value: T } | { ok: false; code: DomainErrorCode };

const TENANT_ID_PATTERN = /^t_[a-z0-9]{4,32}$/;
const RESOURCE_ID_PATTERN = /^acct_[a-z0-9]{6,40}$/;
/** Upper bound for a balance, so `bigint` arithmetic cannot exceed a signed 64-bit column. */
export const MAX_BALANCE_MINOR = (1n << 63n) - 1n;

/** A validated tenant identifier. The private constructor means every instance passed `parse`. */
export class TenantId {
  readonly value: string;
  private constructor(value: string) {
    this.value = value;
  }

  static parse(raw: unknown): TenantId {
    if (typeof raw !== 'string' || !TENANT_ID_PATTERN.test(raw)) {
      throw new DomainInvariantError('INVALID_TENANT_ID');
    }
    return new TenantId(raw);
  }

  equals(other: TenantId): boolean {
    return this.value === other.value;
  }
}

/**
 * A resource identifier that cannot exist without the tenant it belongs to. The tenant comes
 * from the authenticated principal, never from the request path or body, so a client cannot
 * name another tenant's row.
 */
export class TenantScopedResourceId {
  readonly tenantId: TenantId;
  readonly resourceId: string;
  private constructor(tenantId: TenantId, resourceId: string) {
    this.tenantId = tenantId;
    this.resourceId = resourceId;
  }

  static bind(tenantId: TenantId, rawResourceId: unknown): TenantScopedResourceId {
    if (typeof rawResourceId !== 'string' || !RESOURCE_ID_PATTERN.test(rawResourceId)) {
      throw new DomainInvariantError('INVALID_RESOURCE_ID');
    }
    return new TenantScopedResourceId(tenantId, rawResourceId);
  }

  /** Composite storage key: tenant is part of the primary key, not a filter you can forget. */
  get storageKey(): string {
    return `${this.tenantId.value}:${this.resourceId}`;
  }
}

/** A strictly positive amount in integer minor units, capped by a per-command business limit. */
export class BoundedMoneyAmount {
  readonly minor: bigint;
  private constructor(minor: bigint) {
    this.minor = minor;
  }

  static of(minor: bigint, maxMinor: bigint): BoundedMoneyAmount {
    if (minor <= 0n) {
      throw new DomainInvariantError('NON_POSITIVE_AMOUNT');
    }
    if (minor > maxMinor) {
      throw new DomainInvariantError('AMOUNT_EXCEEDS_LIMIT');
    }
    return new BoundedMoneyAmount(minor);
  }
}

const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,63}$/i;

/** An e-mail address that can only be built from an identity-provider claim marked verified. */
export class VerifiedEmail {
  readonly value: string;
  private constructor(value: string) {
    this.value = value;
  }

  static fromIdentityClaim(claim: { email: unknown; emailVerified: unknown }): VerifiedEmail {
    if (typeof claim.email !== 'string' || !EMAIL_PATTERN.test(claim.email)) {
      throw new DomainInvariantError('INVALID_EMAIL');
    }
    if (claim.emailVerified !== true) {
      throw new DomainInvariantError('EMAIL_NOT_VERIFIED');
    }
    return new VerifiedEmail(claim.email.toLowerCase());
  }
}

export type AccountStatus = 'PENDING' | 'ACTIVE' | 'FROZEN' | 'CLOSED';

/** Legal transitions of the account lifecycle state machine; anything else is rejected. */
export const ACCOUNT_TRANSITIONS: Readonly<Record<AccountStatus, readonly AccountStatus[]>> = {
  PENDING: ['ACTIVE', 'CLOSED'],
  ACTIVE: ['FROZEN', 'CLOSED'],
  FROZEN: ['ACTIVE', 'CLOSED'],
  CLOSED: [],
};

export type DomainPrincipal = { subject: string; tenantId: TenantId };

type AccountRecord = {
  tenantId: string;
  resourceId: string;
  balanceMinor: bigint;
  status: AccountStatus;
  displayName: string;
};

export type PersistenceWrite = { key: string; field: string; value: string };

/**
 * Aggregate boundary for tenant accounts. Every command binds the resource to the principal's
 * tenant, validates domain primitives, and checks invariants before appending to
 * `persistenceLog`. A rejected command never produces a persistence write.
 */
export class TenantDomainGuard {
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
      if (
        claimedTenant !== undefined &&
        !TenantId.parse(claimedTenant).equals(principal.tenantId)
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
    if (keys.some((k) => !TenantDomainGuard.PATCHABLE_FIELDS.has(k))) {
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
