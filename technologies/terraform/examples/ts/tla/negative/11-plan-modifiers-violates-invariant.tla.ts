// Seeded-bug spec: plan modifier ignores prior state, so useStateForUnknownRetainsPrior fails (exit 12).
// Bounds: prior arn in {none, arn-known, arn-other}; config arn in {omitted, unknown, provided}; at most 1 plan action.
// Unmodeled: RequiresReplace modifiers, Update/Delete CRUD calls, provider RPC serialization, and Terraform Core's action graph.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (PluginFrameworkSimulator).
import {
  PluginFrameworkSimulator,
  createUnknown,
  isUnknown,
  type ProviderSchema,
  type PlanModifier,
} from './mutants/11-plan-modifier-bug.ts';

type PriorChoice = 'none' | 'arn-known' | 'arn-other';
type ConfigChoice = 'omitted' | 'unknown' | 'provided';
type PlannedKind = 'missing' | 'unknown' | 'arn-known' | 'arn-other' | 'arn-provided';

const schema: ProviderSchema = {
  providerAttributes: {},
  resources: {
    aws_s3_bucket: {
      bucket: { type: 'string', required: true },
      arn: { type: 'string', computed: true },
    },
  },
};

const useStateForUnknown: PlanModifier = {
  attribute: 'arn',
  modify: (priorVal, configVal) => {
    if ((configVal === undefined || isUnknown(configVal)) && priorVal !== undefined) {
      return priorVal;
    }
    return configVal ?? createUnknown('Computed by AWS');
  },
};

const simulator = new PluginFrameworkSimulator(schema, [useStateForUnknown]);

let lastPrior: PriorChoice = 'none';
let lastConfig: ConfigChoice = 'omitted';
let plannedKind: PlannedKind = 'missing';
let actions: 0 | 1 = 0;

export const plan = (prior: PriorChoice, configArn: ConfigChoice) => {
  if (actions >= 1) return;
  const priorState =
    prior === 'none'
      ? null
      : { bucket: 'my-bucket', arn: prior === 'arn-known' ? 'arn-known' : 'arn-other' };
  const config: Record<string, unknown> = { bucket: 'my-bucket' };
  if (configArn === 'unknown') config['arn'] = createUnknown('Computed by AWS');
  if (configArn === 'provided') config['arn'] = 'arn-provided';
  const planned = simulator.planResourceChange('aws_s3_bucket', priorState, config);
  const arn = planned['arn'];
  plannedKind =
    arn === undefined
      ? 'missing'
      : isUnknown(arn)
        ? 'unknown'
        : arn === 'arn-known'
          ? 'arn-known'
          : arn === 'arn-other'
            ? 'arn-other'
            : 'arn-provided';
  lastPrior = prior;
  lastConfig = configArn;
  actions = 1;
};

// Invariant: [Module 11 §4](../../../../modules/11-provider-internals-and-plugin-framework.md#4-the-plan-modification-engine-and-crud-execution)
// UseStateForUnknown retains a known prior arn when config omits or leaves it unknown, while first creation yields an unknown arn.
export const useStateForUnknownRetainsPrior = (): boolean => {
  if (actions === 0) return true;
  if (lastPrior === 'none') {
    if (lastConfig === 'omitted' || lastConfig === 'unknown') return plannedKind === 'unknown';
    return plannedKind === 'arn-provided';
  }
  if (lastConfig === 'omitted' || lastConfig === 'unknown') return plannedKind === lastPrior;
  return plannedKind === 'arn-provided';
};
