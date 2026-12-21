import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Executable models for Module 26: Secure-by-Design System Architecture.
 * Covers:
 *  1. `TenantDomainGuard`: DDD domain primitives (`TenantId`, `TenantScopedResourceId`,
 *     `BoundedMoneyAmount`, `VerifiedEmail`) that make cross-tenant BOLA/IDOR access,
 *     mass assignment, negative/overflow amounts, and illegal state transitions unrepresentable
 *     before any write reaches persistence.
 *  2. `ApiDefensePipeline`: an ordered edge -> gateway -> service -> data composition of the
 *     seven API protections (rate limiting, CORS, NoSQL operator stripping, WAF, workload
 *     identity, CSRF, XSS headers) plus a default-deny RBAC/ABAC/ACL `PolicyEngine` in which an
 *     explicit `forbid` overrides any `permit`.
 *  3. `FieldRedactingAuditLogger`: recursive key- and pattern-based masking of secrets and PII
 *     before a structured log line is emitted.
 *  4. `CiSecurityGateEvaluator`: a fail-closed release gate where critical CVEs, leaked secrets,
 *     unverified lockfiles/SBOM/provenance, high-risk IaC findings, or a failed scanner block
 *     promotion.
 * Everything is pure and deterministic: clocks and nonces are injected, and nothing touches the
 * network.
 */

// ---------------------------------------------------------------------------
// 2. ApiDefensePipeline, PolicyEngine, and FieldRedactingAuditLogger
// ---------------------------------------------------------------------------
// Pure state-machine cores live in secure-by-design-core.ts (dependency-free for TLA-ts);
// this module injects the constant-time SHA-256 CSRF token comparator and re-exports the rest.

import {
  ApiDefensePipeline as ApiDefensePipelineCore,
  type ApiDefenseConfig,
} from './secure-by-design-core.ts';

export {
  ACCOUNT_TRANSITIONS,
  ApiConfigError,
  BoundedMoneyAmount,
  DomainInvariantError,
  MAX_BALANCE_MINOR,
  NaiveControllerRepository,
  TenantDomainGuard,
  TenantId,
  TenantScopedResourceId,
  VerifiedEmail,
  DEFENSE_STAGE_ORDER,
  FieldRedactingAuditLogger,
  PolicyEngine,
  REDACTED,
  SanitizedQueryFilter,
  TENANT_ISOLATION_FORBID,
  aclPermit,
  buildStrictCsp,
  encodeForHtml,
  findInjectionKey,
  isSensitiveKey,
  maskSensitiveText,
  ownerPermit,
  rbacPermit,
  redactValue,
  stepUpForbid,
  validateCorsPolicy,
  validatePolicySet,
  validateSessionCookiePolicy,
} from './secure-by-design-core.ts';
export type {
  AccountStatus,
  Action,
  DomainErrorCode,
  DomainPrincipal,
  DomainResult,
  PersistenceWrite,
  ApiDecision,
  ApiDefenseConfig,
  ApiRequest,
  AuditEvent,
  CorsPolicy,
  CorsViolation,
  DefenseStage,
  Policy,
  PolicyContext,
  PolicyDecision,
  PolicyPrincipal,
  PolicyResource,
  SessionCookiePolicy,
} from './secure-by-design-core.ts';

function constantTimeTokenEqual(presented: string, expected: string): boolean {
  if (expected.length === 0) return false;
  const presentedDigest = createHash('sha256').update(presented).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(presentedDigest, expectedDigest);
}

export class ApiDefensePipeline extends ApiDefensePipelineCore {
  constructor(config: ApiDefenseConfig) {
    super(config, constantTimeTokenEqual);
  }
}

// ---------------------------------------------------------------------------
// 4. CiSecurityGateEvaluator
// ---------------------------------------------------------------------------

export type Environment = 'dev' | 'staging' | 'prod';
export type ScannerName = 'sast' | 'sca' | 'secrets' | 'iac' | 'sbom';
export type ScannerStatus = 'ok' | 'error' | 'skipped';

export const REQUIRED_SCANNERS: readonly ScannerName[] = ['sast', 'sca', 'secrets', 'iac', 'sbom'];

export type DependencyFinding = {
  id: string;
  cvss: number;
  /** Listed in CISA Known Exploited Vulnerabilities. */
  kev: boolean;
  epss: number;
};

export type IacFinding = { rule: string; severity: 'low' | 'medium' | 'high' | 'critical' };

export type Waiver = { findingId: string; expiresAtMs: number; approvedBy: string };

export type ReleaseCandidate = {
  environment: Environment;
  nowMs: number;
  scanners: Readonly<Partial<Record<ScannerName, ScannerStatus>>>;
  sast: { critical: number; high: number };
  dependencies: readonly DependencyFinding[];
  secretsDetected: number;
  lockfileIntegrityVerified: boolean;
  sbom: { present: boolean; signed: boolean };
  provenance: { slsaBuildLevel: 0 | 1 | 2 | 3; verified: boolean };
  iac: readonly IacFinding[];
  waivers: readonly Waiver[];
};

export type GateResult = { promote: boolean; violations: string[]; advisories: string[] };

type EnvPolicy = {
  requireAllScanners: boolean;
  blockSastHigh: boolean;
  blockDependencyHigh: boolean;
  requireLockfile: boolean;
  requireSignedSbom: boolean;
  minSlsaLevel: 0 | 1 | 2 | 3;
  blockIacHigh: boolean;
};

export const ENV_POLICIES: Readonly<Record<Environment, EnvPolicy>> = {
  dev: {
    requireAllScanners: false,
    blockSastHigh: false,
    blockDependencyHigh: false,
    requireLockfile: true,
    requireSignedSbom: false,
    minSlsaLevel: 0,
    blockIacHigh: false,
  },
  staging: {
    requireAllScanners: true,
    blockSastHigh: false,
    blockDependencyHigh: false,
    requireLockfile: true,
    requireSignedSbom: true,
    minSlsaLevel: 2,
    blockIacHigh: true,
  },
  prod: {
    requireAllScanners: true,
    blockSastHigh: true,
    blockDependencyHigh: true,
    requireLockfile: true,
    requireSignedSbom: true,
    minSlsaLevel: 3,
    blockIacHigh: true,
  },
};

/**
 * Release gate. Strictness increases dev -> staging -> prod: secret scanning fails closed in all
 * environments, while all five required scanners fail closed in staging and prod (an omitted,
 * errored, or skipped scanner never silently passes as "no findings").
 */
export class CiSecurityGateEvaluator {
  evaluate(c: ReleaseCandidate): GateResult {
    const policy = ENV_POLICIES[c.environment];
    const violations: string[] = [];
    const advisories: string[] = [];
    const waived = (id: string): boolean =>
      c.waivers.some(
        (w) => w.findingId === id && w.expiresAtMs > c.nowMs && w.approvedBy.length > 0,
      );

    for (const name of REQUIRED_SCANNERS) {
      const status: ScannerStatus = c.scanners[name] ?? 'skipped';
      if (status !== 'ok') {
        if (policy.requireAllScanners || name === 'secrets')
          violations.push(`SCANNER_${status.toUpperCase()}:${name}`);
        else advisories.push(`SCANNER_${status.toUpperCase()}:${name}`);
      }
    }
    // Leaked secrets block everywhere and can never be waived: the fix is rotation, not an exception.
    if (c.secretsDetected > 0) violations.push(`SECRETS_DETECTED:${c.secretsDetected}`);

    if (c.sast.critical > 0) violations.push(`SAST_CRITICAL:${c.sast.critical}`);
    if (c.sast.high > 0)
      (policy.blockSastHigh ? violations : advisories).push(`SAST_HIGH:${c.sast.high}`);

    for (const f of c.dependencies) {
      const critical = f.cvss >= 9 || f.kev;
      const high = !critical && (f.cvss >= 7 || f.epss >= 0.5);
      if (critical) {
        if (waived(f.id) && !f.kev) advisories.push(`WAIVED_CRITICAL:${f.id}`);
        else violations.push(`CRITICAL_CVE:${f.id}`);
      } else if (high) {
        if (policy.blockDependencyHigh && !waived(f.id)) violations.push(`HIGH_CVE:${f.id}`);
        else advisories.push(`HIGH_CVE:${f.id}`);
      }
    }

    if (policy.requireLockfile && !c.lockfileIntegrityVerified)
      violations.push('LOCKFILE_UNVERIFIED');
    if (policy.requireSignedSbom && !(c.sbom.present && c.sbom.signed))
      violations.push('SBOM_MISSING_OR_UNSIGNED');
    if (
      policy.minSlsaLevel > 0 &&
      (!c.provenance.verified || c.provenance.slsaBuildLevel < policy.minSlsaLevel)
    ) {
      violations.push(`PROVENANCE_BELOW_SLSA_L${policy.minSlsaLevel}`);
    }

    for (const f of c.iac) {
      if (f.severity === 'critical') violations.push(`IAC_CRITICAL:${f.rule}`);
      else if (f.severity === 'high')
        (policy.blockIacHigh ? violations : advisories).push(`IAC_HIGH:${f.rule}`);
    }

    return { promote: violations.length === 0, violations, advisories };
  }
}
