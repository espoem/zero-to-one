// Seeded-bug negative spec (expected exit 12).
// Bounds: fixed 3-level hierarchy Organization 1 -> Folder 1 -> Project 1 plus sibling Project 2; members {'dev', 'auditor'}; permissions {'DELETE', 'GET'}; resource scope {'INSIDE', 'OUTSIDE'} Project 1; at most 5 steps. Unmodeled: multi-level folder depth, inherited custom roles, deny policy conditions, group expansion, and the full protected-permission list.
// Implementation: technologies/gcp/examples/lib/gcp-models.ts (ResourceHierarchyEngine).
import { ResourceHierarchyEngineBug as ResourceHierarchyEngine } from './mutants/02-iam-deny-falls-through.ts';

const engine = new ResourceHierarchyEngine();
engine.addNode({ id: 'organizations/1', name: 'org', type: 'ORGANIZATION' });
engine.addNode({ id: 'folders/1', name: 'prod', type: 'FOLDER', parentId: 'organizations/1' });
engine.addNode({ id: 'projects/1', name: 'proj-a', type: 'PROJECT', parentId: 'folders/1' });
engine.addNode({ id: 'projects/2', name: 'proj-b', type: 'PROJECT', parentId: 'organizations/1' });
engine.registerRole('roles/viewer', ['compute.instances.get']);
engine.registerRole('roles/storage.admin', ['storage.objects.delete', 'storage.objects.get']);
engine.setPolicy({
  nodeId: 'organizations/1',
  allowBindings: [{ role: 'roles/viewer', members: ['user:dev@example.com'] }],
});

let denyPermission: 'NONE' | 'DELETE' | 'GET' = 'NONE';
let projectAdminMember: 'none' | 'dev' | 'auditor' = 'none';
let pabSet = false;
let lastPabActive = false;
let lastDenyPermission: 'NONE' | 'DELETE' | 'GET' = 'NONE';
let lastEvaluated = false;
let lastMember: 'none' | 'dev' | 'auditor' = 'none';
let lastPermission: 'NONE' | 'DELETE' | 'GET' = 'NONE';
let lastScope: 'NONE' | 'INSIDE' | 'OUTSIDE' = 'NONE';
let lastAllowed = false;
let lastDecision: 'ALLOW' | 'DENY' | 'DEFAULT_DENY' | 'NONE' = 'NONE';
let steps = 0;

export const setFolderDeny = (permission: 'DELETE' | 'GET'): void => {
  if (steps >= 5) return;
  const apiPermission =
    permission === 'DELETE' ? 'storage.objects.delete' : 'compute.instances.get';
  engine.setPolicy({
    nodeId: 'folders/1',
    allowBindings: [],
    denyRules: [
      {
        deniedPermissions: [apiPermission],
        deniedPrincipals: ['principalSet://goog/public:all'],
      },
    ],
  });
  denyPermission = permission;
  steps += 1;
};

export const setProjectAdminAllow = (member: 'dev' | 'auditor'): void => {
  if (steps >= 5) return;
  engine.setPolicy({
    nodeId: 'projects/1',
    allowBindings: [{ role: 'roles/storage.admin', members: [`user:${member}@example.com`] }],
  });
  projectAdminMember = member;
  steps += 1;
};

export const restrictDevWithPab = (): void => {
  if (steps >= 5) return;
  engine.setPrincipalAccessBoundary({
    principal: 'user:dev@example.com',
    permittedResourcePrefixes: ['projects/1'],
  });
  pabSet = true;
  steps += 1;
};

export const evaluateAccess = (
  member: 'dev' | 'auditor',
  permission: 'DELETE' | 'GET',
  scope: 'INSIDE' | 'OUTSIDE',
): void => {
  if (steps >= 5) return;
  const apiPermission =
    permission === 'DELETE' ? 'storage.objects.delete' : 'compute.instances.get';
  const resourceId =
    scope === 'INSIDE' ? 'projects/1/zones/a/instances/vm-1' : 'projects/2/zones/a/instances/vm-2';
  const result = engine.evaluateAccess({
    principal: `user:${member}@example.com`,
    permission: apiPermission,
    resourceId,
  });
  lastEvaluated = true;
  lastMember = member;
  lastPermission = permission;
  lastScope = scope;
  lastPabActive = pabSet;
  lastDenyPermission = denyPermission;
  lastAllowed = result.allowed;
  lastDecision = result.decision;
  steps += 1;
};

// Invariant: [Module 02 §3](../../../modules/02-iam-service-accounts-and-workload-identity.md#3-deterministic-evaluation-logic-allow-vs-deny-policies) — a matching Deny policy at a Folder overrides a Project-level storage.admin Allow binding.
export const explicitDenyPrecedence = (): boolean => {
  if (
    !lastEvaluated ||
    lastDenyPermission !== 'DELETE' ||
    lastPermission !== 'DELETE' ||
    lastScope !== 'INSIDE' ||
    lastMember !== 'dev' ||
    projectAdminMember !== 'dev'
  ) {
    return true;
  }
  return lastDecision === 'DENY' && lastAllowed === false;
};

// Invariant: [Module 02 §6](../../../modules/02-iam-service-accounts-and-workload-identity.md#6-principal-access-boundaries-pab) — a Principal Access Boundary denies the principal outside its permitted resource prefixes even when an Organization Allow policy grants the permission.
export const principalBoundaryBlocksOutside = (): boolean => {
  if (!lastEvaluated || !lastPabActive || lastMember !== 'dev' || lastScope !== 'OUTSIDE') {
    return true;
  }
  return lastDecision === 'DENY' && lastAllowed === false;
};
