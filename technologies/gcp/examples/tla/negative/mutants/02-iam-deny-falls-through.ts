// Seeded-bug mutant of ResourceHierarchyEngine: matching Deny rules are skipped.
export type ResourceNodeType = 'ORGANIZATION' | 'FOLDER' | 'PROJECT' | 'RESOURCE';

export interface ResourceNode {
  id: string;
  name: string;
  type: ResourceNodeType;
  parentId?: string;
  tags?: Record<string, string>;
}

export interface IamCondition {
  expression: string; // CEL expression, e.g. "resource.tags['environment'] == 'prod'"
  title?: string;
}

export interface AllowBinding {
  role: string;
  members: string[]; // e.g. ["user:alice@example.com", "serviceAccount:sa@project.iam.gserviceaccount.com"]
  condition?: IamCondition;
}

export interface DenyRule {
  deniedPermissions: string[]; // e.g. ["storage.objects.delete"]
  deniedPrincipals: string[]; // e.g. ["principalSet://goog/public:all"]
  exceptionPrincipals?: string[]; // e.g. ["user:admin@example.com"]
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
  permittedResourcePrefixes: string[]; // e.g. ["//cloudresourcemanager.googleapis.com/projects/my-prod-*"]
}

export class ResourceHierarchyEngineBug {
  private nodes: Map<string, ResourceNode> = new Map();
  private policies: Map<string, IamPolicy> = new Map();
  private roles: Map<string, string[]> = new Map(); // role -> permissions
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

    // If sub-resource is not explicitly registered, fall back to enclosing project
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

    return path; // from target resource up to Organization root
  }

  private evaluateCondition(
    condition: IamCondition,
    context?: IamEvaluationRequest['context'],
  ): boolean {
    const expr = condition.expression.trim();

    // Tag matching: e.g. resource.tags['environment'] == 'prod'
    const tagMatch = expr.match(/resource\.tags\['([^']+)'\]\s*==\s*'([^']+)'/);
    if (tagMatch) {
      const [, tagKey, tagValue] = tagMatch;
      return context?.resourceTags?.[tagKey!] === tagValue;
    }

    return false;
  }

  public evaluateAccess(request: IamEvaluationRequest): IamEvaluationResult {
    // Step 1: Principal Access Boundary (PAB) check
    const boundary = this.boundaries.get(request.principal);
    if (boundary) {
      const resourceAllowed = boundary.permittedResourcePrefixes.some((prefix) =>
        request.resourceId.startsWith(prefix.replace(/\*$/, '')),
      );
      if (!resourceAllowed) {
        return {
          allowed: false,
          decision: 'DENY',
          reason: `Access blocked by Principal Access Boundary for ${request.principal}`,
        };
      }
    }

    const ancestry = this.getAncestryPath(request.resourceId);
    if (ancestry.length === 0) {
      return {
        allowed: false,
        decision: 'DEFAULT_DENY',
        reason: `Resource ${request.resourceId} not found in hierarchy`,
      };
    }

    // Step 2: Evaluate Deny policies across hierarchy (Deny trumps Allow everywhere)
    for (const node of ancestry) {
      const policy = this.policies.get(node.id);
      if (!policy?.denyRules) continue;

      for (const denyRule of policy.denyRules) {
        // Check if permission matches
        const permissionMatches =
          denyRule.deniedPermissions.includes(request.permission) ||
          denyRule.deniedPermissions.includes('*');

        // Seeded bug: matching Deny rules are skipped, so Deny falls through to Allow.
        if (permissionMatches) continue;

        // Check if principal is covered and not in exceptions
        const isException = denyRule.exceptionPrincipals?.includes(request.principal);
        if (isException) continue;

        const isDeniedPrincipal =
          denyRule.deniedPrincipals.includes(request.principal) ||
          denyRule.deniedPrincipals.includes('principalSet://goog/public:all');

        if (isDeniedPrincipal) {
          // Check condition if present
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

    // Step 3: Evaluate Allow policies inheriting from Organization down to Resource
    // In GCP, permissions union down the hierarchy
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

        // Check IAM condition if present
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
