import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isBreakGlassIsolated,
  resolveInheritedDenies,
  type BreakGlassAccount,
  type OrganizationUnit,
} from './lib/02-governance-hierarchy.ts';

describe('Module 02: Resource Hierarchy & Governance Guardrails', () => {
  it('models policy inheritance and preventive SCP / Org Policy constraints', () => {
    const orgHierarchy: OrganizationUnit[] = [
      { id: 'root', parent: null, appliedScpDenyActions: ['s3:DeleteBucketPolicy'] },
      { id: 'ou-core', parent: 'root', appliedScpDenyActions: [] },
      { id: 'ou-prod', parent: 'ou-core', appliedScpDenyActions: ['rds:DeleteDBInstance'] },
      { id: 'acc-prod-db-1', parent: 'ou-prod', appliedScpDenyActions: [] },
    ];

    // Effective preventive denies propagate down the tree
    const prodAccountDenies = resolveInheritedDenies(orgHierarchy, 'acc-prod-db-1');
    assert.deepEqual(
      prodAccountDenies.sort(),
      ['rds:DeleteDBInstance', 's3:DeleteBucketPolicy'].sort(),
    );
  });

  it('proves break-glass account isolation from central identity provider', () => {
    // Break-glass accounts must have emergency local credentials in an external vault (e.g. YubiKey/Hardware token),
    // bypassing corrupted corporate IdP / SSO outages
    const emergencyAccount: BreakGlassAccount = {
      accountId: '999999999999',
      ssoFederationEnabled: false,
      hardwareMfaEnforced: true,
      alertOnConsoleLoginTopic: 'arn:aws:sns:us-east-1:111122223333:SecurityP0Incident',
    };
    assert.strictEqual(emergencyAccount.ssoFederationEnabled, false);
    assert.strictEqual(emergencyAccount.hardwareMfaEnforced, true);
    assert.strictEqual(isBreakGlassIsolated(emergencyAccount), true);
  });
});
