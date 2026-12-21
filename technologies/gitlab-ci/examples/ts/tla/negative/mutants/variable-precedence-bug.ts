// Faithful copy of VariableScopeContext and resolveVariablePrecedence from
// technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts with one seeded bug:
// the Policy variables entry is assigned precedence level 5 instead of level 1.
export interface VariableScopeContext {
  policyVariables?: Record<string, string>; // 1
  manualVariables?: Record<string, string>; // 2
  triggerVariables?: Record<string, string>; // 3 (pipeline variable: triggers API)
  scheduledVariables?: Record<string, string>; // 3 (pipeline variable: schedule)
  parentPipelineVariables?: Record<string, string>; // 3 (pipeline variable: upstream pipeline)
  projectEnvVariables?: Record<string, string>; // 4
  projectVariables?: Record<string, string>; // 5
  groupEnvVariables?: Record<string, string>; // 6
  groupVariables?: Record<string, string>; // 7
  instanceVariables?: Record<string, string>; // 8
  dotenvVariables?: Record<string, string>; // 9
  jobRuleVariables?: Record<string, string>; // 10
  jobVariables?: Record<string, string>; // 11
  workflowRuleVariables?: Record<string, string>; // 12
  rootVariables?: Record<string, string>; // 13
  deploymentVariables?: Record<string, string>; // 14
  predefinedVariables?: Record<string, string>; // 15
}

export function resolveVariablePrecedence(
  varName: string,
  ctx: VariableScopeContext,
): { value: string | undefined; level: number; source: string } {
  const nonOverridable = new Set([
    'CI_ENVIRONMENT_ID',
    'CI_ENVIRONMENT_SLUG',
    'CI_ENVIRONMENT_URL',
    'CI_PAGES_URL',
  ]);
  if (
    nonOverridable.has(varName) &&
    ctx.predefinedVariables &&
    Object.prototype.hasOwnProperty.call(ctx.predefinedVariables, varName)
  ) {
    return {
      value: ctx.predefinedVariables[varName],
      level: 15,
      source: 'Predefined variables (non-overridable)',
    };
  }
  const levels: Array<{ level: number; source: string; vars?: Record<string, string> }> = [
    { level: 5, source: 'Policy variables', vars: ctx.policyVariables },
    { level: 2, source: 'Manual job variables', vars: ctx.manualVariables },
    { level: 3, source: 'Pipeline variables (triggers API)', vars: ctx.triggerVariables },
    { level: 3, source: 'Pipeline variables (pipeline schedule)', vars: ctx.scheduledVariables },
    {
      level: 3,
      source: 'Pipeline variables (upstream pipeline)',
      vars: ctx.parentPipelineVariables,
    },
    {
      level: 4,
      source: 'Project-level environment-scoped variables',
      vars: ctx.projectEnvVariables,
    },
    { level: 5, source: 'Project-level CI variables', vars: ctx.projectVariables },
    {
      level: 6,
      source: 'Group-level environment-scoped variables',
      vars: ctx.groupEnvVariables,
    },
    { level: 7, source: 'Group-level CI variables', vars: ctx.groupVariables },
    { level: 8, source: 'Instance-level variables', vars: ctx.instanceVariables },
    { level: 9, source: 'dotenv report variables', vars: ctx.dotenvVariables },
    { level: 10, source: 'Job-level rules:variables', vars: ctx.jobRuleVariables },
    { level: 11, source: 'Job-level .gitlab-ci.yml variables', vars: ctx.jobVariables },
    { level: 12, source: 'workflow:rules:variables', vars: ctx.workflowRuleVariables },
    { level: 13, source: 'Root-level (global) .gitlab-ci.yml variables', vars: ctx.rootVariables },
    { level: 14, source: 'Deployment variables', vars: ctx.deploymentVariables },
    { level: 15, source: 'Predefined variables', vars: ctx.predefinedVariables },
  ];

  for (const lvl of levels) {
    if (lvl.vars && Object.prototype.hasOwnProperty.call(lvl.vars, varName)) {
      return {
        value: lvl.vars[varName],
        level: lvl.level,
        source: lvl.source,
      };
    }
  }

  return { value: undefined, level: -1, source: 'Not Found' };
}
