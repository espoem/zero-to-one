// Seeded-bug spec: mutant violates policyForbidOverridesPermit with a seeded bug, so exit 12 is expected.
// Bounds: policies allow-reader permits role reader read + TENANT_ISOLATION_FORBID, principals alice (tenant a|b), role reader|guest, resource in tenant a, at most 2 evaluations.
// Unmodeled: ACL/ReBAC/ABAC policies beyond tenant isolation, step-up auth, and deny-only policies without permits.
// Implementation: architecture/system-design/examples/lib/secure-by-design-core.ts (PolicyEngine, TENANT_ISOLATION_FORBID, rbacPermit).
import { PolicyEngine } from './mutants/policy-engine-bug.ts';
import { TENANT_ISOLATION_FORBID, rbacPermit } from '../../lib/secure-by-design-core.ts';

const engine = new PolicyEngine([
  TENANT_ISOLATION_FORBID,
  rbacPermit('allow-reader', 'reader', ['read']),
]);
let steps = 0;
let violation = false;

export const evaluate = (crossTenant: boolean, role: 'reader' | 'guest') => {
  if (steps >= 2) return;
  const decision = engine.evaluate({
    principal: {
      subject: 'alice',
      tenantId: crossTenant ? 'tenant-b' : 'tenant-a',
      roles: role === 'reader' ? ['reader'] : [],
      authAgeSeconds: 0,
    },
    action: 'read',
    resource: {
      id: 'res-1',
      tenantId: 'tenant-a',
      ownerSubject: 'alice',
      classification: 'public',
    },
  });
  if (crossTenant) {
    if (decision.decision !== 'DENY' || decision.reason !== 'FORBID_OVERRIDE') violation = true;
  } else if (role === 'reader') {
    if (decision.decision !== 'ALLOW' || decision.reason !== 'PERMIT') violation = true;
  } else if (decision.decision !== 'DENY' || decision.reason !== 'DEFAULT_DENY') {
    violation = true;
  }
  steps += 1;
};

// Invariant: [Module 26 §4.2](../../../modules/26-secure-by-design-architecture.md#42-verified-fail-closed-pipeline-startup-and-policy-algebra)
// Any matching forbid overrides every permit; otherwise matching permits allow and unmatched requests default-deny.
export const policyForbidOverridesPermit = (): boolean => !violation;
