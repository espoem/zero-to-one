// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 7 evaluation scenarios (empty, allow, explicit-deny, scp-deny, cross-account-no-identity, boundary-deny, same-account-resource-allow), at most 2 evaluate transitions.
// Unmodeled: wildcard pattern edge cases beyond s3:GetObject, condition operators beyond StringEquals, RCP evaluation, session policies, and policy size limits.
// Implementation: technologies/aws/examples/lib/aws-models.ts (evaluateIamPolicy).
import {
  evaluateIamPolicy,
  type EvaluationContext,
  type PolicyDocument,
} from './mutants/02-iam-policy-bug.ts';

type Scenario =
  | 'empty'
  | 'allow'
  | 'explicit-deny'
  | 'scp-deny'
  | 'cross-account-no-identity'
  | 'boundary-deny'
  | 'same-account-resource-allow';

const aliceArn = 'arn:aws:iam::111122223333:user/Alice';
const objectArn = 'arn:aws:s3:::corporate-finance-vault/reports/q3.pdf';

const allowAllS3: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [{ Sid: 'AllowAllS3', Effect: 'Allow', Action: 's3:*', Resource: '*' }],
};

const denyRead: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [{ Sid: 'DenyRead', Effect: 'Deny', Action: 's3:GetObject', Resource: objectArn }],
};

const ec2OnlyScp: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [{ Sid: 'ScpEc2Only', Effect: 'Allow', Action: 'ec2:*', Resource: '*' }],
};

const resourceAllowAlice: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'ResourceAllowAlice',
      Effect: 'Allow',
      Principal: aliceArn,
      Action: 's3:GetObject',
      Resource: objectArn,
    },
  ],
};

const ec2OnlyBoundary: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [{ Sid: 'BoundaryEc2Only', Effect: 'Allow', Action: 'ec2:*', Resource: '*' }],
};

const contextFor = (scenario: Scenario): EvaluationContext => {
  switch (scenario) {
    case 'empty':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [],
      };
    case 'allow':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [allowAllS3],
      };
    case 'explicit-deny':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [allowAllS3, denyRead],
      };
    case 'scp-deny':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [allowAllS3],
        scpPolicies: [ec2OnlyScp],
      };
    case 'cross-account-no-identity':
      return {
        principalArn: 'arn:aws:iam::999988887777:user/ExternalDev',
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: false,
        identityPolicies: [],
        resourcePolicy: resourceAllowAlice,
      };
    case 'boundary-deny':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [allowAllS3],
        permissionBoundary: ec2OnlyBoundary,
      };
    case 'same-account-resource-allow':
      return {
        principalArn: aliceArn,
        action: 's3:GetObject',
        resourceArn: objectArn,
        isSameAccount: true,
        identityPolicies: [],
        resourcePolicy: resourceAllowAlice,
        permissionBoundary: ec2OnlyBoundary,
      };
  }
};

const expectedDecision = (scenario: Scenario): string => {
  switch (scenario) {
    case 'empty':
      return 'DEFAULT_DENY';
    case 'allow':
      return 'ACCESS_ALLOWED';
    case 'explicit-deny':
      return 'EXPLICIT_DENY';
    case 'scp-deny':
      return 'SCP_DENY';
    case 'cross-account-no-identity':
      return 'CROSS_ACCOUNT_IDENTITY_DENY';
    case 'boundary-deny':
      return 'PERMISSION_BOUNDARY_DENY';
    case 'same-account-resource-allow':
      return 'ACCESS_ALLOWED';
  }
};

let scenario: Scenario | 'none' = 'none';
let decision = '';
let steps = 0;

export const evaluate = (next: Scenario) => {
  if (steps >= 2) return;
  const result = evaluateIamPolicy(contextFor(next));
  scenario = next;
  decision = result.decision;
  steps += 1;
};

// Invariant: [Module 02 §2](../../../modules/02-iam-in-depth-and-policy-evaluation.md#2-deterministic-policy-evaluation-algorithm)
// Every scenario ends with the decision dictated by the documented precedence order.
export const evaluationPrecedenceHolds = (): boolean => {
  if (scenario === 'none') return true;
  return decision === expectedDecision(scenario);
};
