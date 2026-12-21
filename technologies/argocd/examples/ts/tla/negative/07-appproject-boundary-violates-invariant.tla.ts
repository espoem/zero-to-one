// Seeded-bug spec: validateAppProjectAccess accepts a forbidden repository when its destination matches, violating appProjectBoundaryHolds (exit 12).
// Bounds: requested repository in {team-a-repo, forbidden-repo}; requested namespace in {team-a-dev, other-ns}; at most 4 requests per run.
// Unmodeled: wildcard pattern edge cases beyond the fixture, manifest resource allow/deny lists, Casbin RBAC evaluation, and cluster-level impersonation.
// Implementation: technologies/argocd/examples/ts/lib/argocd-model.ts (validateAppProjectAccess).
import { validateAppProjectAccess, type AppProject } from './mutants/appproject-boundary-bug.ts';

type RepoChoice = 'team-a-repo' | 'forbidden-repo';
type NamespaceChoice = 'team-a-dev' | 'other-ns';

const project: AppProject = {
  name: 'team-a',
  description: 'Team A Project',
  sourceRepos: ['https://github.com/org/team-a-*'],
  destinations: [{ server: 'https://kubernetes.default.svc', namespace: 'team-a-*' }],
};

let syncedRepo: RepoChoice | 'none' = 'none';
let syncedNamespace: NamespaceChoice | 'none' = 'none';
let requestCount: 0 | 1 | 2 | 3 | 4 = 0;

const repoUrl = (repo: RepoChoice): string =>
  repo === 'team-a-repo'
    ? 'https://github.com/org/team-a-repo'
    : 'https://github.com/org/forbidden-repo';

const namespaceValue = (ns: NamespaceChoice): string =>
  ns === 'team-a-dev' ? 'team-a-dev' : 'other-ns';

export const requestSync = (repo: RepoChoice, ns: NamespaceChoice) => {
  if (requestCount >= 4) return;
  const allowed = validateAppProjectAccess(
    project,
    repoUrl(repo),
    'https://kubernetes.default.svc',
    namespaceValue(ns),
  );
  if (allowed) {
    syncedRepo = repo;
    syncedNamespace = ns;
  }
  requestCount = (requestCount + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 07 §1](../../../../modules/07-multi-tenancy-rbac-and-secrets.md#1-multi-tenancy-foundations-with-appprojects)
// Any sync accepted by the AppProject boundary must target only permitted repositories and namespaces.
export const appProjectBoundaryHolds = (): boolean => {
  if (syncedRepo === 'none') return true;
  return syncedRepo === 'team-a-repo' && syncedNamespace === 'team-a-dev';
};
