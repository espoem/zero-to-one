// Seeded-bug negative spec: unmatched requests return ALLOWED instead of implicit deny (expected exit 12).
// Bounds: fixed 2-statement policy (Allow s3:GetObject on corporate-data/*, Deny on confidential/*);
// 3 request classes (public object, confidential object, unmatched action); at most 4 evaluations.
// Unmodeled: SCP/permission-boundary composition, cross-account resource policies, IpAddress CIDR matching.
// Implementation: architecture/cloud-foundations/examples/lib/cloud-models.ts (IamEvaluator).
import { IamEvaluator, type IamDecision, type IamPolicy } from './mutants/03-iam-default-allow.ts';

const policies: IamPolicy[] = [
  {
    statements: [
      {
        sid: 'AllowAllS3Read',
        effect: 'Allow',
        actions: ['s3:GetObject', 's3:ListBucket'],
        resources: ['arn:aws:s3:::corporate-data/*'],
      },
      {
        sid: 'DenyConfidentialFolder',
        effect: 'Deny',
        actions: ['s3:GetObject'],
        resources: ['arn:aws:s3:::corporate-data/confidential/*'],
      },
    ],
  },
];

let lastTarget: 'public' | 'confidential' | 'unmatched' | 'none' = 'none';
let lastDecision: IamDecision = 'DENIED_DEFAULT';
let steps = 0;

export function evaluateObject(target: 'public' | 'confidential'): void {
  if (steps >= 4) return;
  const resource =
    target === 'public'
      ? 'arn:aws:s3:::corporate-data/public-reports/q3.csv'
      : 'arn:aws:s3:::corporate-data/confidential/salaries.csv';
  lastDecision = IamEvaluator.evaluate(policies, {
    principal: 'arn:aws:iam::1111:user/analyst',
    action: 's3:GetObject',
    resource,
  });
  lastTarget = target;
  steps += 1;
}

export function evaluateUnmatchedAction(action: 's3:PutObject' | 's3:DeleteObject'): void {
  if (steps >= 4) return;
  lastDecision = IamEvaluator.evaluate(policies, {
    principal: 'arn:aws:iam::1111:user/analyst',
    action,
    resource: 'arn:aws:s3:::corporate-data/public-reports/q3.csv',
  });
  lastTarget = 'unmatched';
  steps += 1;
}

// Invariant: [Module 03 §2](../../../modules/03-identity-and-authorization-models.md#2-formal-iam-evaluation-algorithm)
// An explicit Deny on the confidential prefix absorbs the broad Allow and returns DENIED_EXPLICIT, while the public object stays ALLOWED.
export function explicitDenyIsAbsorbing(): boolean {
  if (lastTarget === 'confidential') return lastDecision === 'DENIED_EXPLICIT';
  if (lastTarget === 'public') return lastDecision === 'ALLOWED';
  return true;
}

// Invariant: [Module 03 §2](../../../modules/03-identity-and-authorization-models.md#2-formal-iam-evaluation-algorithm)
// A request matching no Allow statement evaluates to implicit default deny rather than ALLOWED.
export function defaultDenyWhenUnmatched(): boolean {
  if (lastTarget === 'unmatched') return lastDecision === 'DENIED_DEFAULT';
  return true;
}
