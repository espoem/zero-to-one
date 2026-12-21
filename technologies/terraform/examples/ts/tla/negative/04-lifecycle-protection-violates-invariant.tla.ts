// Seeded-bug spec: inverted prevent_destroy guard allows protected resources to be destroyed or replaced, so preventDestroyBlocksDestruction fails (exit 12).
// Bounds: resource exists and configured states encoded as booleans; protection in {unprotected, protected}; at most 2 lifecycle actions.
// Unmodeled: create_before_destroy collisions, replace_triggered_by dependency changes, ignore_changes, and provider API errors.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (planInstanceLifecycle).
import {
  planInstanceLifecycle,
  PreventDestroyError,
  type InstancePlan,
} from './mutants/04-prevent-destroy-bug.ts';

let exists: 0 | 1 = 1;
let protectedResource: 0 | 1 = 1;
let lastOutcome: 'none' | 'blocked' | 'destroyed' | 'replaced' | 'noop' = 'none';
let steps: 0 | 1 | 2 = 0;
let violation = false;

export const setProtection = (value: 0 | 1) => {
  if (steps >= 2) return;
  protectedResource = value;
  steps = (steps + 1) as 0 | 1 | 2;
};

export const attemptRemove = () => {
  if (steps >= 2 || exists !== 1) return;
  try {
    const plan: InstancePlan = planInstanceLifecycle({
      address: 'aws_rds_cluster.main',
      isExisting: true,
      isConfigured: false,
      lifecycle: { preventDestroy: protectedResource === 1 },
    });
    if (plan.action === 'destroy') {
      exists = 0;
      lastOutcome = 'destroyed';
      if (protectedResource === 1) violation = true;
    } else {
      lastOutcome = 'noop';
    }
  } catch (err) {
    if (err instanceof PreventDestroyError) {
      lastOutcome = 'blocked';
    } else {
      violation = true;
    }
  }
  steps = (steps + 1) as 0 | 1 | 2;
};

export const attemptReplace = (mode: 'cbd' | 'dbc') => {
  if (steps >= 2 || exists !== 1) return;
  try {
    const plan: InstancePlan = planInstanceLifecycle({
      address: 'aws_db_instance.main',
      isExisting: true,
      isConfigured: true,
      oldAttrs: { engine_version: '15.4' },
      newAttrs: { engine_version: '16.1', force_new: 'yes' },
      lifecycle: {
        preventDestroy: protectedResource === 1,
        createBeforeDestroy: mode === 'cbd',
      },
    });
    if (plan.action === 'replace-cbd' || plan.action === 'replace-dbc') {
      lastOutcome = 'replaced';
      if (protectedResource === 1) violation = true;
    } else {
      lastOutcome = 'noop';
    }
  } catch (err) {
    if (err instanceof PreventDestroyError) {
      lastOutcome = 'blocked';
    } else {
      violation = true;
    }
  }
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 04 §5](../../../../modules/04-providers-resources-and-lifecycle.md#5-lifecycle-customization--safety-invariants)
// A resource with lifecycle.prevent_destroy = true rejects both removal and replacement plans, leaving the resource present.
export const preventDestroyBlocksDestruction = (): boolean => {
  if (violation) return false;
  if (protectedResource === 1 && exists === 0) return false;
  if (protectedResource === 1 && (lastOutcome === 'destroyed' || lastOutcome === 'replaced')) {
    return false;
  }
  return true;
};
