import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CedarEngine,
  ReBACEngine,
  getInvoiceSecure,
  type CedarPolicy,
  type Invoice,
} from './lib/10-authorization.ts';

/**
 * Module 10: Authorization Models: RBAC, ABAC, ReBAC (Zanzibar) & Cedar
 * Demonstrates ReBAC graph traversal with userset rewrites,
 * Cedar forbid-overrides-permit evaluation, and BOLA/IDOR prevention.
 */

describe('Module 10: Authorization Models (ReBAC & Cedar)', () => {
  it('traverses ReBAC relationship graphs and userset rewrites successfully', () => {
    const rebac = new ReBACEngine();

    // Alice is a member of engineering group
    rebac.addTuple({ object: 'group:eng', relation: 'member', user: 'user:alice' });

    // Engineering group has editor access to folder:project_phoenix
    rebac.addTuple({
      object: 'folder:project_phoenix',
      relation: 'editor',
      user: 'group:eng#member',
    });

    // doc_2026 has parent folder:project_phoenix
    rebac.addTuple({
      object: 'document:doc_2026',
      relation: 'parent',
      user: 'folder:project_phoenix',
    });

    // Alice wants to view doc_2026:
    // Path: doc_2026 --(parent)--> folder:project_phoenix --(editor/viewer)--> group:eng#member --(member)--> user:alice
    assert.equal(rebac.check('document:doc_2026', 'viewer', 'user:alice'), true);
    assert.equal(rebac.check('document:doc_2026', 'editor', 'user:alice'), true);

    // Bob is not in engineering and has no access
    assert.equal(rebac.check('document:doc_2026', 'viewer', 'user:bob'), false);
  });

  it('enforces Cedar Forbid-Overrides-Permit and Default-Deny semantics', () => {
    const policies: CedarPolicy[] = [
      // Policy 1: Engineers can read/write EngineeringDocs
      {
        id: 'p1',
        effect: 'permit',
        principalRole: 'Engineer',
        action: 'Read',
        resourcePrefix: 'doc:eng:',
      },
      // Policy 2: Strict security guardrail: FORBID access if IP is suspicious!
      {
        id: 'p2',
        effect: 'forbid',
        action: '*',
        condition: (ctx) => ctx.isSuspiciousIP === true,
      },
    ];

    const cedar = new CedarEngine(policies);

    // Normal engineer on clean IP -> PERMIT
    assert.equal(
      cedar.evaluate('Engineer', 'Read', 'doc:eng:spec', { isSuspiciousIP: false }),
      'permit',
    );

    // Engineer on suspicious IP -> FORBID OVERRIDES PERMIT! -> DENY
    assert.equal(
      cedar.evaluate('Engineer', 'Read', 'doc:eng:spec', { isSuspiciousIP: true }),
      'deny',
    );

    // Unmatched action or role -> DEFAULT DENY
    assert.equal(
      cedar.evaluate('Engineer', 'Delete', 'doc:eng:spec', { isSuspiciousIP: false }),
      'deny',
    );
    assert.equal(
      cedar.evaluate('Intern', 'Read', 'doc:eng:spec', { isSuspiciousIP: false }),
      'deny',
    );
  });

  it('prevents BOLA / IDOR by enforcing tenant and user ownership matching', () => {
    const invoices: Invoice[] = [
      { id: 'inv_100', tenantId: 'tenant_alice', amount: 500 },
      { id: 'inv_101', tenantId: 'tenant_bob', amount: 9999 },
    ];

    // Secure accessor function
    const getInvoiceSecureFor = (requestedId: string, authenticatedTenant: string) =>
      getInvoiceSecure(invoices, requestedId, authenticatedTenant);

    // Alice queries her own invoice -> Allowed
    assert.ok(getInvoiceSecureFor('inv_100', 'tenant_alice'));

    // Alice queries Bob's invoice (BOLA attempt) -> Rejected (null)
    assert.equal(getInvoiceSecureFor('inv_101', 'tenant_alice'), null);
  });
});
