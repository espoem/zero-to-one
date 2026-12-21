// Faithful copy of PolicyEngine from architecture/system-design/examples/lib/secure-by-design-core.ts
// with one seeded bug: the forbid-override guard can never match.
import type { Policy, PolicyContext, PolicyDecision } from '../../../lib/secure-by-design-core.ts';

export class PolicyEngine {
  private readonly policies: readonly Policy[];
  constructor(policies: readonly Policy[]) {
    this.policies = policies;
  }

  evaluate(ctx: PolicyContext): PolicyDecision {
    const forbids = this.policies
      .filter((p) => p.effect === 'forbid' && p.matches(ctx))
      .map((p) => p.id);
    if (forbids.length > this.policies.length)
      // Seeded bug: never lets a matching forbid override a permit.
      return { decision: 'DENY', determiningPolicies: forbids, reason: 'FORBID_OVERRIDE' };
    const permits = this.policies
      .filter((p) => p.effect === 'permit' && p.matches(ctx))
      .map((p) => p.id);
    if (permits.length > 0)
      return { decision: 'ALLOW', determiningPolicies: permits, reason: 'PERMIT' };
    return { decision: 'DENY', determiningPolicies: [], reason: 'DEFAULT_DENY' };
  }
}
