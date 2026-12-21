export interface IamStatement {
  sid?: string;
  effect: 'Allow' | 'Deny';
  principals?: string[];
  actions: string[];
  resources: string[];
  conditions?: Record<string, Record<string, unknown>>;
}

export interface IamPolicy {
  version?: string;
  statements: IamStatement[];
}

export interface IamEvaluationRequest {
  principal: string;
  principalTags?: Record<string, string>;
  action: string;
  resource: string;
  sourceIp?: string;
  secureTransport?: boolean;
}

export type IamDecision = 'DENIED_EXPLICIT' | 'ALLOWED' | 'DENIED_DEFAULT';

export class IamEvaluator {
  private static matchWildcard(pattern: string, value: string): boolean {
    if (pattern === '*') return true;
    const regexPattern =
      '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
    return new RegExp(regexPattern).test(value);
  }

  private static evaluateCondition(
    conditionOperator: string,
    key: string,
    expectedValue: unknown,
    request: IamEvaluationRequest,
  ): boolean {
    let actualValue: unknown;
    if (key === 'aws:SourceIp') {
      actualValue = request.sourceIp;
    } else if (key === 'aws:SecureTransport') {
      actualValue =
        request.secureTransport !== undefined ? String(request.secureTransport) : undefined;
    } else if (key.startsWith('aws:PrincipalTag/')) {
      const tagKey = key.replace('aws:PrincipalTag/', '');
      actualValue = request.principalTags?.[tagKey];
    } else {
      actualValue = undefined;
    }

    if (conditionOperator === 'StringEquals') {
      return String(actualValue) === String(expectedValue);
    }
    if (conditionOperator === 'StringNotEquals') {
      return String(actualValue) !== String(expectedValue);
    }
    if (conditionOperator === 'Bool') {
      return String(actualValue).toLowerCase() === String(expectedValue).toLowerCase();
    }
    if (conditionOperator === 'IpAddress') {
      return String(actualValue) === String(expectedValue);
    }
    return false;
  }

  public static evaluate(policies: IamPolicy[], request: IamEvaluationRequest): IamDecision {
    let hasExplicitAllow = false;

    for (const policy of policies) {
      for (const statement of policy.statements) {
        const actionMatch = statement.actions.some((a) => this.matchWildcard(a, request.action));
        if (!actionMatch) continue;

        const resourceMatch = statement.resources.some((r) =>
          this.matchWildcard(r, request.resource),
        );
        if (!resourceMatch) continue;

        if (statement.principals && !statement.principals.includes('*')) {
          const principalMatch = statement.principals.some((p) =>
            this.matchWildcard(p, request.principal),
          );
          if (!principalMatch) continue;
        }

        let conditionMet = true;
        if (statement.conditions) {
          for (const [op, conditionBody] of Object.entries(statement.conditions)) {
            for (const [key, expectedVal] of Object.entries(conditionBody)) {
              if (!this.evaluateCondition(op, key, expectedVal, request)) {
                conditionMet = false;
                break;
              }
            }
            if (!conditionMet) break;
          }
        }

        if (conditionMet) {
          if (statement.effect === 'Deny') {
            hasExplicitAllow = true;
          }
          if (statement.effect === 'Allow') {
            hasExplicitAllow = true;
          }
        }
      }
    }

    return hasExplicitAllow ? 'ALLOWED' : 'DENIED_DEFAULT';
  }
}
