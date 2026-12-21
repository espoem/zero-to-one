/**
 * Seeded-bug mutant of ResourceHierarchyEngine: the Principal Access Boundary check is removed.
 */

export type ResourceNodeType = 'ORGANIZATION' | 'FOLDER' | 'PROJECT' | 'RESOURCE';

export interface ResourceNode {
  id: string;
  name: string;
  type: ResourceNodeType;
  parentId?: string;
  tags?: Record<string, string>;
}

export interface IamCondition {
  expression: string;
  title?: string;
}

export interface AllowBinding {
  role: string;
  members: string[];
  condition?: IamCondition;
}

export interface DenyRule {
  deniedPermissions: string[];
  deniedPrincipals: string[];
  exceptionPrincipals?: string[];
  denialCondition?: IamCondition;
}

export interface IamPolicy {
  nodeId: string;
  allowBindings: AllowBinding[];
  denyRules?: DenyRule[];
}

export interface IamEvaluationRequest {
  principal: string;
  permission: string;
  resourceId: string;
  context?: {
    requestTime?: Date;
    resourceTags?: Record<string, string>;
  };
}

export interface IamEvaluationResult {
  allowed: boolean;
  decision: 'ALLOW' | 'DENY' | 'DEFAULT_DENY';
  reason: string;
  grantedAtNodeId?: string;
  grantedRole?: string;
  deniedAtNodeId?: string;
}

export interface PrincipalAccessBoundary {
  principal: string;
  permittedResourcePrefixes: string[];
}

export class ResourceHierarchyEngineBug {
  private nodes: Map<string, ResourceNode> = new Map();
  private policies: Map<string, IamPolicy> = new Map();
  private roles: Map<string, string[]> = new Map();
  private boundaries: Map<string, PrincipalAccessBoundary> = new Map();

  public addNode(node: ResourceNode): void {
    this.nodes.set(node.id, node);
  }

  public registerRole(role: string, permissions: string[]): void {
    this.roles.set(role, permissions);
  }

  public setPolicy(policy: IamPolicy): void {
    this.policies.set(policy.nodeId, policy);
  }

  public setPrincipalAccessBoundary(pab: PrincipalAccessBoundary): void {
    this.boundaries.set(pab.principal, pab);
  }

  public getAncestryPath(resourceId: string): ResourceNode[] {
    const path: ResourceNode[] = [];
    let current = this.nodes.get(resourceId);

    if (!current) {
      const projectMatch = resourceId.match(/^(projects\/[^/]+)/);
      if (projectMatch && projectMatch[1]) {
        current = this.nodes.get(projectMatch[1]);
      }
    }

    while (current) {
      path.push(current);
      if (!current.parentId) break;
      current = this.nodes.get(current.parentId);
    }

    return path;
  }

  private evaluateCondition(
    condition: IamCondition,
    context?: IamEvaluationRequest['context'],
  ): boolean {
    const expr = condition.expression.trim();
    const tagMatch = expr.match(/resource\.tags\['([^']+)'\]\s*==\s*'([^']+)'/);
    if (tagMatch) {
      const [, tagKey, tagValue] = tagMatch;
      return context?.resourceTags?.[tagKey!] === tagValue;
    }
    return false;
  }

  public evaluateAccess(request: IamEvaluationRequest): IamEvaluationResult {
    // Seeded bug: Principal Access Boundary check is removed.
    const ancestry = this.getAncestryPath(request.resourceId);
    if (ancestry.length === 0) {
      return {
        allowed: false,
        decision: 'DEFAULT_DENY',
        reason: `Resource ${request.resourceId} not found in hierarchy`,
      };
    }

    for (const node of ancestry) {
      const policy = this.policies.get(node.id);
      if (!policy?.denyRules) continue;

      for (const denyRule of policy.denyRules) {
        const permissionMatches =
          denyRule.deniedPermissions.includes(request.permission) ||
          denyRule.deniedPermissions.includes('*');

        if (!permissionMatches) continue;
        const isException = denyRule.exceptionPrincipals?.includes(request.principal);
        if (isException) continue;

        const isDeniedPrincipal =
          denyRule.deniedPrincipals.includes(request.principal) ||
          denyRule.deniedPrincipals.includes('principalSet://goog/public:all');

        if (isDeniedPrincipal) {
          if (denyRule.denialCondition) {
            const condApplies = this.evaluateCondition(denyRule.denialCondition, request.context);
            if (!condApplies) continue;
          }

          return {
            allowed: false,
            decision: 'DENY',
            reason: `Explicit Deny policy at ${node.type} ${node.id}`,
            deniedAtNodeId: node.id,
          };
        }
      }
    }

    for (const node of ancestry) {
      const policy = this.policies.get(node.id);
      if (!policy?.allowBindings) continue;

      for (const binding of policy.allowBindings) {
        const principalMatches =
          binding.members.includes(request.principal) ||
          binding.members.includes('allUsers') ||
          binding.members.includes('allAuthenticatedUsers');

        if (!principalMatches) continue;

        const rolePermissions = this.roles.get(binding.role) ?? [];
        if (!rolePermissions.includes(request.permission) && !rolePermissions.includes('*')) {
          continue;
        }

        if (binding.condition) {
          const conditionPassed = this.evaluateCondition(binding.condition, request.context);
          if (!conditionPassed) continue;
        }

        return {
          allowed: true,
          decision: 'ALLOW',
          reason: `Granted by role ${binding.role} bound at ${node.type} ${node.id}`,
          grantedAtNodeId: node.id,
          grantedRole: binding.role,
        };
      }
    }

    return {
      allowed: false,
      decision: 'DEFAULT_DENY',
      reason: `No Allow binding grants permission ${request.permission} to ${request.principal}`,
    };
  }
}
