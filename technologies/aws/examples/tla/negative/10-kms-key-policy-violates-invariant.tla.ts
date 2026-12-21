// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 2 keys (delegating key A, restrictive key B), 2 principals (Alice directly allowed, Bob grant-only), grant state toggled on key B, key enabled state toggled on both, at most 4 transitions.
// Unmodeled: AES-GCM encryption/decryption, random key material, multi-region key replicas, grant constraints, and retiring principals.
// Implementation: technologies/aws/examples/lib/10-kms-key-policy.ts (evaluateKmsKeyAccess).
import type { PolicyDocument } from '../../lib/02-iam-policy-evaluation.ts';
import { evaluateKmsKeyAccess, type KmsKeyAccessState } from './mutants/10-kms-key-policy-bug.ts';

const accountId = '111122223333';
const aliceArn = `arn:aws:iam::${accountId}:user/Alice`;
const bobArn = `arn:aws:iam::${accountId}:user/Bob`;
const rootArn = `arn:aws:iam::${accountId}:root`;

const rootDelegationPolicy: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'EnableIAMUserPermissions',
      Effect: 'Allow',
      Action: 'kms:*',
      Resource: '*',
      Principal: { AWS: rootArn },
    },
  ],
};

const restrictivePolicy: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'AllowAliceDirectly',
      Effect: 'Allow',
      Action: 'kms:*',
      Resource: '*',
      Principal: { AWS: aliceArn },
    },
  ],
};

const aliceAllow: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'AllowDecrypt',
      Effect: 'Allow',
      Action: 'kms:Decrypt',
      Resource: `arn:aws:kms:us-east-1:${accountId}:key/key-a`,
    },
  ],
};

const aliceDeny: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'DenyDecrypt',
      Effect: 'Deny',
      Action: 'kms:Decrypt',
      Resource: `arn:aws:kms:us-east-1:${accountId}:key/key-a`,
    },
  ],
};

const bobAllow: PolicyDocument = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'AllowBobDecrypt',
      Effect: 'Allow',
      Action: 'kms:Decrypt',
      Resource: '*',
    },
  ],
};

let keyAEnabled = true;
let keyBEnabled = true;
let bobGrant = false;
let steps: 0 | 1 | 2 | 3 | 4 = 0;

const keyState = (which: 'a' | 'b'): KmsKeyAccessState => {
  if (which === 'a') {
    return {
      keyId: 'key-a',
      arn: `arn:aws:kms:us-east-1:${accountId}:key/key-a`,
      account: accountId,
      keyPolicy: rootDelegationPolicy,
      keyState: keyAEnabled ? 'Enabled' : 'Disabled',
      grants: [],
    };
  }
  return {
    keyId: 'key-b',
    arn: `arn:aws:kms:us-east-1:${accountId}:key/key-b`,
    account: accountId,
    keyPolicy: restrictivePolicy,
    keyState: keyBEnabled ? 'Enabled' : 'Disabled',
    grants: bobGrant
      ? [
          {
            grantId: 'grant-1',
            granteePrincipal: bobArn,
            operations: ['Decrypt'],
          },
        ]
      : [],
  };
};

export const toggleKey = (which: 'a' | 'b') => {
  if (steps >= 4) return;
  if (which === 'a') keyAEnabled = !keyAEnabled;
  else keyBEnabled = !keyBEnabled;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const createGrant = () => {
  if (steps >= 4 || bobGrant) return;
  bobGrant = true;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const retireGrant = () => {
  if (steps >= 4 || !bobGrant) return;
  bobGrant = false;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 10 §2](../../../modules/10-security-governance-and-cryptography.md#2-kms-key-policies--delegation-mechanics)
// Disabled keys deny every principal, root delegation enables identity-policy Allows, explicit identity Deny overrides them, and a grant-only key admits the grantee only while the grant is active.
export const kmsAccessPolicyBoundary = (): boolean => {
  const keyA = keyState('a');
  const keyB = keyState('b');

  const aliceOnA = evaluateKmsKeyAccess(keyA, aliceArn, 'kms:Decrypt', [aliceAllow]);
  if (aliceOnA.allowed !== keyAEnabled) return false;
  const expectedReason = keyAEnabled ? 'AllowedViaIamDelegation' : 'KeyDisabled';
  if (aliceOnA.reason !== expectedReason) return false;

  const aliceDeniedOnA = evaluateKmsKeyAccess(keyA, aliceArn, 'kms:Decrypt', [aliceDeny]);
  if (aliceDeniedOnA.allowed) return false;

  const bobOnB = evaluateKmsKeyAccess(keyB, bobArn, 'kms:Decrypt', [bobAllow]);
  if (bobOnB.allowed !== (keyBEnabled && bobGrant)) return false;
  if (bobGrant && keyBEnabled && bobOnB.reason !== 'AllowedViaGrant') return false;
  if (!bobGrant && keyBEnabled && bobOnB.reason !== 'DeniedBecauseKeyPolicyOmitsIamDelegation') {
    return false;
  }

  const aliceOnB = evaluateKmsKeyAccess(keyB, aliceArn, 'kms:Decrypt', []);
  if (aliceOnB.allowed !== keyBEnabled) return false;
  return true;
};
