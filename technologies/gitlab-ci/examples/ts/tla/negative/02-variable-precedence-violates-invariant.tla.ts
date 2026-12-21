// Seeded-bug spec: Policy variables are mislabeled at precedence level 5 instead of level 1, so precedenceOrder must fail (exit 12).
// Bounds: variable name VAR (and the four non-overridable predefined names), all 15 precedence scopes present or absent, at most 2 scopes set at once, one literal value per scope.
// Unmodeled: multiple variables in one context, environment/group scope matching at runtime, masked/protected variable rules, project/group/inheritance YAML resolution, and contention between simultaneous pipelines.
// Implementation: technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts (resolveVariablePrecedence).
import {
  resolveVariablePrecedence,
  type VariableScopeContext,
} from './mutants/variable-precedence-bug.ts';

type ScopeName =
  | 'policy'
  | 'manual'
  | 'trigger'
  | 'scheduled'
  | 'parent'
  | 'projectEnv'
  | 'project'
  | 'groupEnv'
  | 'group'
  | 'instance'
  | 'dotenv'
  | 'jobRule'
  | 'job'
  | 'workflowRule'
  | 'root'
  | 'deployment'
  | 'predefined';

type ScopeState = Record<ScopeName, 'unset' | 'v1'>;

const emptyScopes: ScopeState = {
  policy: 'unset',
  manual: 'unset',
  trigger: 'unset',
  scheduled: 'unset',
  parent: 'unset',
  projectEnv: 'unset',
  project: 'unset',
  groupEnv: 'unset',
  group: 'unset',
  instance: 'unset',
  dotenv: 'unset',
  jobRule: 'unset',
  job: 'unset',
  workflowRule: 'unset',
  root: 'unset',
  deployment: 'unset',
  predefined: 'unset',
};

let scopes: ScopeState = { ...emptyScopes };

const setCount = (): number => {
  let count = 0;
  for (const key of Object.keys(emptyScopes) as ScopeName[]) {
    if (scopes[key] === 'v1') count += 1;
  }
  return count;
};

export const setScope = (scope: ScopeName) => {
  if (scopes[scope] !== 'unset' || setCount() >= 2) return;
  scopes = { ...scopes, [scope]: 'v1' };
};

export const clearScope = (scope: ScopeName) => {
  if (scopes[scope] === 'unset') return;
  scopes = { ...scopes, [scope]: 'unset' };
};

const context = (): VariableScopeContext => ({
  policyVariables: scopes.policy === 'v1' ? { VAR: 'v1' } : undefined,
  manualVariables: scopes.manual === 'v1' ? { VAR: 'v1' } : undefined,
  triggerVariables: scopes.trigger === 'v1' ? { VAR: 'v1' } : undefined,
  scheduledVariables: scopes.scheduled === 'v1' ? { VAR: 'v1' } : undefined,
  parentPipelineVariables: scopes.parent === 'v1' ? { VAR: 'v1' } : undefined,
  projectEnvVariables: scopes.projectEnv === 'v1' ? { VAR: 'v1' } : undefined,
  projectVariables: scopes.project === 'v1' ? { VAR: 'v1' } : undefined,
  groupEnvVariables: scopes.groupEnv === 'v1' ? { VAR: 'v1' } : undefined,
  groupVariables: scopes.group === 'v1' ? { VAR: 'v1' } : undefined,
  instanceVariables: scopes.instance === 'v1' ? { VAR: 'v1' } : undefined,
  dotenvVariables: scopes.dotenv === 'v1' ? { VAR: 'v1' } : undefined,
  jobRuleVariables: scopes.jobRule === 'v1' ? { VAR: 'v1' } : undefined,
  jobVariables: scopes.job === 'v1' ? { VAR: 'v1' } : undefined,
  workflowRuleVariables: scopes.workflowRule === 'v1' ? { VAR: 'v1' } : undefined,
  rootVariables: scopes.root === 'v1' ? { VAR: 'v1' } : undefined,
  deploymentVariables: scopes.deployment === 'v1' ? { VAR: 'v1' } : undefined,
  predefinedVariables:
    scopes.predefined === 'v1'
      ? {
          VAR: 'v1',
          CI_ENVIRONMENT_ID: 'pd',
          CI_ENVIRONMENT_SLUG: 'pd',
          CI_ENVIRONMENT_URL: 'pd',
          CI_PAGES_URL: 'pd',
        }
      : undefined,
});

const expectedLevelNow = (): number => {
  if (scopes.policy === 'v1') return 1;
  if (scopes.manual === 'v1') return 2;
  if (scopes.trigger === 'v1') return 3;
  if (scopes.scheduled === 'v1') return 3;
  if (scopes.parent === 'v1') return 3;
  if (scopes.projectEnv === 'v1') return 4;
  if (scopes.project === 'v1') return 5;
  if (scopes.groupEnv === 'v1') return 6;
  if (scopes.group === 'v1') return 7;
  if (scopes.instance === 'v1') return 8;
  if (scopes.dotenv === 'v1') return 9;
  if (scopes.jobRule === 'v1') return 10;
  if (scopes.job === 'v1') return 11;
  if (scopes.workflowRule === 'v1') return 12;
  if (scopes.root === 'v1') return 13;
  if (scopes.deployment === 'v1') return 14;
  if (scopes.predefined === 'v1') return 15;
  return -1;
};

const expectedSourceNow = (): string => {
  if (scopes.policy === 'v1') return 'Policy variables';
  if (scopes.manual === 'v1') return 'Manual job variables';
  if (scopes.trigger === 'v1') return 'Pipeline variables (triggers API)';
  if (scopes.scheduled === 'v1') return 'Pipeline variables (pipeline schedule)';
  if (scopes.parent === 'v1') return 'Pipeline variables (upstream pipeline)';
  if (scopes.projectEnv === 'v1') return 'Project-level environment-scoped variables';
  if (scopes.project === 'v1') return 'Project-level CI variables';
  if (scopes.groupEnv === 'v1') return 'Group-level environment-scoped variables';
  if (scopes.group === 'v1') return 'Group-level CI variables';
  if (scopes.instance === 'v1') return 'Instance-level variables';
  if (scopes.dotenv === 'v1') return 'dotenv report variables';
  if (scopes.jobRule === 'v1') return 'Job-level rules:variables';
  if (scopes.job === 'v1') return 'Job-level .gitlab-ci.yml variables';
  if (scopes.workflowRule === 'v1') return 'workflow:rules:variables';
  if (scopes.root === 'v1') return 'Root-level (global) .gitlab-ci.yml variables';
  if (scopes.deployment === 'v1') return 'Deployment variables';
  if (scopes.predefined === 'v1') return 'Predefined variables';
  return 'Not Found';
};

// Invariant: [Module 02 §4](../../../../modules/02-gitlab-ci-execution-model-and-dag.md#4-variable-precedence-hierarchy)
// The resolved variable is the first set scope in precedence order with its level,
// value, and exact source label.
export const precedenceOrder = (): boolean => {
  const ctx = context();
  const resolved = resolveVariablePrecedence('VAR', ctx);
  if (resolved.level !== expectedLevelNow()) return false;
  if (resolved.source !== expectedSourceNow()) return false;
  const expectedValue = expectedLevelNow() === -1 ? undefined : 'v1';
  return resolved.value === expectedValue;
};

type ProtectedName =
  | 'CI_ENVIRONMENT_ID'
  | 'CI_ENVIRONMENT_SLUG'
  | 'CI_ENVIRONMENT_URL'
  | 'CI_PAGES_URL';

const protectedMatches = (varName: ProtectedName, ctx: VariableScopeContext): boolean => {
  const protectedResolution = resolveVariablePrecedence(varName, ctx);
  if (scopes.predefined === 'v1') {
    if (protectedResolution.value !== 'pd') return false;
    if (protectedResolution.level !== 15) return false;
    if (protectedResolution.source !== 'Predefined variables (non-overridable)') return false;
  } else {
    if (protectedResolution.value !== undefined) return false;
    if (protectedResolution.level !== -1) return false;
    if (protectedResolution.source !== 'Not Found') return false;
  }
  return true;
};

// Invariant: [Module 02 §4](../../../../modules/02-gitlab-ci-execution-model-and-dag.md#4-variable-precedence-hierarchy)
// The four non-overridable predefined variables resolve only from the predefined tier.
export const nonOverridableWins = (): boolean => {
  const ctx = context();
  return (
    protectedMatches('CI_ENVIRONMENT_ID', ctx) &&
    protectedMatches('CI_ENVIRONMENT_SLUG', ctx) &&
    protectedMatches('CI_ENVIRONMENT_URL', ctx) &&
    protectedMatches('CI_PAGES_URL', ctx)
  );
};
