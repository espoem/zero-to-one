// Faithful copy of evaluateIamPolicy from technologies/aws/examples/lib/02-iam-policy-evaluation.ts
// with one seeded bug: explicit Deny statements are ignored.
export type Effect = 'Allow' | 'Deny';

export interface Statement {
  Sid?: string;
  Effect: Effect;
  Principal?: string | string[] | Record<string, string | string[]>;
  Action: string | string[];
  Resource: string | string[];
  Condition?: Record<string, Record<string, string | number | boolean>>;
}

export interface PolicyDocument {
  Version: string;
  Statement: Statement[];
}

export interface EvaluationContext {
  principalArn: string;
  action: string;
  resourceArn: string;
  isSameAccount: boolean;
  identityPolicies: PolicyDocument[];
  resourcePolicy?: PolicyDocument;
  scpPolicies?: PolicyDocument[];
  permissionBoundary?: PolicyDocument;
  sessionPolicy?: PolicyDocument;
  contextValues?: Record<string, string | number | boolean>;
}

export type EvaluationDecision =
  | 'ACCESS_ALLOWED'
  | 'EXPLICIT_DENY'
  | 'DEFAULT_DENY'
  | 'SCP_DENY'
  | 'PERMISSION_BOUNDARY_DENY'
  | 'SESSION_POLICY_DENY'
  | 'CROSS_ACCOUNT_IDENTITY_DENY';

export interface EvaluationResult {
  decision: EvaluationDecision;
  allowed: boolean;
  reason: string;
  matchedStatements: Statement[];
}

function matchPattern(pattern: string, value: string): boolean {
  if (pattern === '*') return true;
  if (!pattern.includes('*') && !pattern.includes('?')) {
    return pattern.toLowerCase() === value.toLowerCase();
  }
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  const regex = new RegExp(`^${escaped}$`, 'i');
  return regex.test(value);
}

function matchesAction(statementAction: string | string[], targetAction: string): boolean {
  const actions = Array.isArray(statementAction) ? statementAction : [statementAction];
  return actions.some((act) => matchPattern(act, targetAction));
}

function matchesResource(statementResource: string | string[], targetResource: string): boolean {
  const resources = Array.isArray(statementResource) ? statementResource : [statementResource];
  return resources.some((res) => matchPattern(res, targetResource));
}

function evaluateConditions(
  condition: Statement['Condition'],
  contextValues?: Record<string, string | number | boolean>,
): boolean {
  if (!condition || Object.keys(condition).length === 0) return true;
  if (!contextValues) return false;

  for (const [operator, keyMap] of Object.entries(condition)) {
    for (const [key, expectedValue] of Object.entries(keyMap)) {
      const actualValue = contextValues[key];
      if (actualValue === undefined) return false;

      if (operator === 'StringEquals') {
        if (String(actualValue) !== String(expectedValue)) return false;
      } else if (operator === 'StringNotEquals') {
        if (String(actualValue) === String(expectedValue)) return false;
      } else if (operator === 'NumericLessThanEquals') {
        if (Number(actualValue) > Number(expectedValue)) return false;
      } else if (operator === 'Bool') {
        if (Boolean(actualValue) !== Boolean(expectedValue)) return false;
      }
    }
  }
  return true;
}

function findStatements(
  policies: PolicyDocument[],
  action: string,
  resource: string,
  contextValues?: Record<string, string | number | boolean>,
): Statement[] {
  const matched: Statement[] = [];
  for (const policy of policies) {
    for (const stmt of policy.Statement) {
      if (
        matchesAction(stmt.Action, action) &&
        matchesResource(stmt.Resource, resource) &&
        evaluateConditions(stmt.Condition, contextValues)
      ) {
        matched.push(stmt);
      }
    }
  }
  return matched;
}

export function evaluateIamPolicy(ctx: EvaluationContext): EvaluationResult {
  const allPolicies: PolicyDocument[] = [...ctx.identityPolicies];
  if (ctx.resourcePolicy) allPolicies.push(ctx.resourcePolicy);
  if (ctx.scpPolicies) allPolicies.push(...ctx.scpPolicies);
  if (ctx.permissionBoundary) allPolicies.push(ctx.permissionBoundary);
  if (ctx.sessionPolicy) allPolicies.push(ctx.sessionPolicy);

  // 1. Check for ANY explicit deny across all applicable policies
  const allStatements = findStatements(allPolicies, ctx.action, ctx.resourceArn, ctx.contextValues);
  // Seeded bug: explicit Deny statements are ignored.
  const explicitDenies = allStatements.filter((s) => s.Effect === 'Deny' && s.Sid === '__never__');
  if (explicitDenies.length > 0) {
    return {
      decision: 'EXPLICIT_DENY',
      allowed: false,
      reason: `Action '${ctx.action}' explicitly denied by statement '${explicitDenies[0]?.Sid ?? 'Unnamed'}'`,
      matchedStatements: explicitDenies,
    };
  }

  // 2. Check Service Control Policies (SCPs)
  if (ctx.scpPolicies && ctx.scpPolicies.length > 0) {
    const scpMatches = findStatements(
      ctx.scpPolicies,
      ctx.action,
      ctx.resourceArn,
      ctx.contextValues,
    );
    const scpAllows = scpMatches.filter((s) => s.Effect === 'Allow');
    if (scpAllows.length === 0) {
      return {
        decision: 'SCP_DENY',
        allowed: false,
        reason: `Action '${ctx.action}' not allowed by Organization Service Control Policies`,
        matchedStatements: scpMatches,
      };
    }
  }

  // 3. Evaluate Resource Policy vs Identity Policy
  let resourceAllowed = false;
  if (ctx.resourcePolicy) {
    const resStatements = findStatements(
      [ctx.resourcePolicy],
      ctx.action,
      ctx.resourceArn,
      ctx.contextValues,
    );
    if (resStatements.some((s) => s.Effect === 'Allow')) {
      resourceAllowed = true;
    }
  }

  const identityStatements = findStatements(
    ctx.identityPolicies,
    ctx.action,
    ctx.resourceArn,
    ctx.contextValues,
  );
  const identityAllowed = identityStatements.some((s) => s.Effect === 'Allow');

  if (ctx.isSameAccount) {
    if (!resourceAllowed && !identityAllowed) {
      return {
        decision: 'DEFAULT_DENY',
        allowed: false,
        reason: `No matching Allow in identity or resource policies in same-account context`,
        matchedStatements: [],
      };
    }
  } else {
    // Cross-account evaluation
    if (ctx.resourcePolicy && resourceAllowed) {
      if (!identityAllowed) {
        return {
          decision: 'CROSS_ACCOUNT_IDENTITY_DENY',
          allowed: false,
          reason: `Cross-account access allowed by resource policy but missing required Allow in principal identity policy`,
          matchedStatements: identityStatements,
        };
      }
    } else {
      return {
        decision: 'DEFAULT_DENY',
        allowed: false,
        reason: `Cross-account access denied: resource policy did not permit principal`,
        matchedStatements: [],
      };
    }
  }

  // 4. Permission Boundary check (constrains identity policies; does not block resource policy grants in same-account)
  if (ctx.permissionBoundary && (!resourceAllowed || !ctx.isSameAccount)) {
    const boundaryStatements = findStatements(
      [ctx.permissionBoundary],
      ctx.action,
      ctx.resourceArn,
      ctx.contextValues,
    );
    if (!boundaryStatements.some((s) => s.Effect === 'Allow')) {
      return {
        decision: 'PERMISSION_BOUNDARY_DENY',
        allowed: false,
        reason: `Action allowed by identity policy but blocked by Permission Boundary`,
        matchedStatements: boundaryStatements,
      };
    }
  }

  // 5. Session Policy check
  if (ctx.sessionPolicy) {
    const sessionStatements = findStatements(
      [ctx.sessionPolicy],
      ctx.action,
      ctx.resourceArn,
      ctx.contextValues,
    );
    if (!sessionStatements.some((s) => s.Effect === 'Allow')) {
      return {
        decision: 'SESSION_POLICY_DENY',
        allowed: false,
        reason: `Action blocked by temporary credentials Session Policy`,
        matchedStatements: sessionStatements,
      };
    }
  }

  return {
    decision: 'ACCESS_ALLOWED',
    allowed: true,
    reason: `Access granted by applicable IAM policies`,
    matchedStatements: allStatements.filter((s) => s.Effect === 'Allow'),
  };
}
