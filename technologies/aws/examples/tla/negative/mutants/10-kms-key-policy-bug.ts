// Faithful copy of evaluateKmsKeyAccess from technologies/aws/examples/lib/10-kms-key-policy.ts
// with one seeded bug: disabled key state is not checked.
import type { PolicyDocument } from '../../../lib/02-iam-policy-evaluation.ts';

export interface KmsGrant {
  grantId: string;
  granteePrincipal: string;
  retiringPrincipal?: string;
  operations: string[];
  name?: string;
}

export interface KmsKeyAccessState {
  keyId: string;
  arn: string;
  account: string;
  keyPolicy: PolicyDocument;
  keyState: 'Enabled' | 'Disabled';
  grants: KmsGrant[];
}

function matchesPrincipal(principal: unknown, callerArn: string, _rootArn?: string): boolean {
  if (!principal) return false;
  if (principal === '*') return true;
  if (typeof principal === 'object' && principal !== null) {
    const pObj = principal as Record<string, unknown>;
    if (pObj.AWS) {
      const awsPrincipals = Array.isArray(pObj.AWS) ? pObj.AWS : [pObj.AWS];
      return awsPrincipals.some((p) => p === '*' || p === callerArn);
    }
  }
  return false;
}

function isRootDelegation(principal: unknown, rootArn: string): boolean {
  if (!principal) return false;
  if (principal === '*') return true;
  if (typeof principal === 'object' && principal !== null) {
    const pObj = principal as Record<string, unknown>;
    if (pObj.AWS) {
      const awsPrincipals = Array.isArray(pObj.AWS) ? pObj.AWS : [pObj.AWS];
      return awsPrincipals.some((p) => p === '*' || p === rootArn);
    }
  }
  return false;
}

export function evaluateKmsKeyAccess(
  key: KmsKeyAccessState,
  principalArn: string,
  action: string,
  identityPolicies: PolicyDocument[] = [],
): { allowed: boolean; reason: string } {
  // Seeded bug: KeyDisabled check removed.

  // 1. Check Key Policy statements
  let explicitDenyInKeyPolicy = false;
  let explicitAllowInKeyPolicy = false;
  let rootDelegationInKeyPolicy = false;

  const rootArn = `arn:aws:iam::${key.account}:root`;

  for (const stmt of key.keyPolicy.Statement) {
    const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
    const actionMatches = actions.some((act) => act === '*' || act === 'kms:*' || act === action);
    if (!actionMatches) continue;

    const rawPrincipal = (stmt as unknown as { Principal?: unknown }).Principal;
    const principalMatches = matchesPrincipal(rawPrincipal, principalArn, rootArn);

    if (stmt.Effect === 'Deny' && principalMatches) {
      explicitDenyInKeyPolicy = true;
      break;
    }

    if (stmt.Effect === 'Allow') {
      if (principalMatches) {
        explicitAllowInKeyPolicy = true;
      }
      if (isRootDelegation(rawPrincipal, rootArn)) {
        rootDelegationInKeyPolicy = true;
      }
    }
  }

  if (explicitDenyInKeyPolicy) {
    return { allowed: false, reason: 'ExplicitDenyInKeyPolicy' };
  }

  if (explicitAllowInKeyPolicy) {
    return { allowed: true, reason: 'AllowedByKeyPolicy' };
  }

  // 2. If Key Policy delegates to root, check caller's IAM Identity Policies
  if (rootDelegationInKeyPolicy) {
    for (const idPolicy of identityPolicies) {
      for (const stmt of idPolicy.Statement) {
        const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
        const actionMatches = actions.some(
          (act) => act === '*' || act === 'kms:*' || act === action,
        );
        if (!actionMatches) continue;

        const resources = Array.isArray(stmt.Resource) ? stmt.Resource : [stmt.Resource];
        const resourceMatches = resources.some(
          (res) => res === '*' || res === key.arn || res === key.keyId,
        );
        if (!resourceMatches) continue;

        if (stmt.Effect === 'Deny') {
          return { allowed: false, reason: 'ExplicitDenyInIdentityPolicy' };
        }
        if (stmt.Effect === 'Allow') {
          return { allowed: true, reason: 'AllowedViaIamDelegation' };
        }
      }
    }
  }

  // 3. Check Active Grants on the key
  for (const grant of key.grants) {
    if (grant.granteePrincipal === principalArn || grant.granteePrincipal === '*') {
      const matchesOp = grant.operations.some(
        (op) => op === '*' || op === action || `kms:${op}` === action,
      );
      if (matchesOp) {
        return { allowed: true, reason: 'AllowedViaGrant' };
      }
    }
  }

  // If Key Policy omits root delegation and principal is not in key policy, identity policy cannot help!
  return {
    allowed: false,
    reason: rootDelegationInKeyPolicy ? 'DefaultDeny' : 'DeniedBecauseKeyPolicyOmitsIamDelegation',
  };
}
