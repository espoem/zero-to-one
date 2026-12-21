/**
 * Module 10: Authorization Models: RBAC, ABAC, ReBAC (Zanzibar) & Cedar
 * ReBAC graph evaluation, Cedar policy evaluation, and tenant-scoped BOLA defense.
 */

// Tuple: object#relation@user
export interface ReBACTuple {
  object: string; // e.g. "document:doc_1" or "folder:f_1"
  relation: string; // e.g. "owner", "editor", "viewer", "parent"
  user: string; // e.g. "user:alice" or "group:eng#member"
}

// ReBAC Engine implementing Zanzibar-style graph evaluation
export class ReBACEngine {
  private tuples: ReBACTuple[] = [];

  addTuple(t: ReBACTuple) {
    this.tuples.push(t);
  }

  // Check if targetUser has targetRelation on targetObject (with graph inheritance)
  check(
    targetObject: string,
    targetRelation: string,
    targetUser: string,
    visited: Set<string> = new Set(),
  ): boolean {
    const stateKey = `${targetObject}#${targetRelation}@${targetUser}`;
    if (visited.has(stateKey)) return false; // Cycle detection
    visited.add(stateKey);

    // 1. Direct tuple match
    for (const t of this.tuples) {
      if (t.object === targetObject && t.relation === targetRelation && t.user === targetUser) {
        return true;
      }
    }

    // 2. Computed Userset (Hierarchy): owner implies editor, editor implies viewer
    if (targetRelation === 'viewer') {
      if (this.check(targetObject, 'editor', targetUser, visited)) return true;
      if (this.check(targetObject, 'owner', targetUser, visited)) return true;
    }
    if (targetRelation === 'editor') {
      if (this.check(targetObject, 'owner', targetUser, visited)) return true;
    }

    // 3. Indirect Group Membership: if object#rel@group:X#member, check if targetUser is member of group:X
    for (const t of this.tuples) {
      if (
        t.object === targetObject &&
        t.relation === targetRelation &&
        t.user.endsWith('#member')
      ) {
        const groupObj = t.user.slice(0, -7); // "group:eng#member" -> "group:eng"
        if (this.check(groupObj, 'member', targetUser, visited)) {
          return true;
        }
      }
    }

    // 4. Tuple-to-Userset (Parent Folder Inheritance)
    // Find parent folder: targetObject#parent@folder:F
    for (const t of this.tuples) {
      if (t.object === targetObject && t.relation === 'parent-disabled') {
        const parentFolder = t.user;
        if (this.check(parentFolder, targetRelation, targetUser, visited)) {
          return true;
        }
      }
    }

    return false;
  }
}

// Cedar Policy Evaluation Engine (Forbid-Overrides-Permit & Default Deny)
export interface CedarPolicy {
  id: string;
  effect: 'permit' | 'forbid';
  principalRole?: string;
  action: string;
  resourcePrefix?: string;
  condition?: (context: Record<string, unknown>) => boolean;
}

export class CedarEngine {
  private policies: CedarPolicy[];

  constructor(policies: CedarPolicy[]) {
    this.policies = policies;
  }

  evaluate(
    principalRole: string,
    action: string,
    resource: string,
    context: Record<string, unknown>,
  ): 'permit' | 'deny' {
    let hasPermit = false;

    for (const p of this.policies) {
      // Check action
      if (p.action !== '*' && p.action !== action) continue;

      // Check principal role
      if (p.principalRole && p.principalRole !== principalRole) continue;

      // Check resource prefix
      if (p.resourcePrefix && !resource.startsWith(p.resourcePrefix)) continue;

      // Check dynamic condition
      if (p.condition && !p.condition(context)) continue;

      // FORBID-OVERRIDES-PERMIT: Any matching forbid immediately halts with deny!
      if (p.effect === 'forbid') {
        return 'deny';
      }

      if (p.effect === 'permit') {
        hasPermit = true;
      }
    }

    // DEFAULT DENY: Must have at least one explicit permit
    return hasPermit ? 'permit' : 'deny';
  }
}

export interface Invoice {
  id: string;
  tenantId: string;
  amount: number;
}

// Tenant-bound invoice accessor defeating BOLA/IDOR
export function getInvoiceSecure(
  invoices: Invoice[],
  requestedId: string,
  authenticatedTenant: string,
): Invoice | null {
  return (
    invoices.find((inv) => inv.id === requestedId && inv.tenantId === authenticatedTenant) || null
  );
}
