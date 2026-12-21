// Seeded-bug spec: for_each unchanged keys are misclassified as updates, so stableKeysEliminateIndexShiftChurn fails (exit 12).
// Bounds: 3 keys {a, b, c}; 3 count indexes {0, 1, 2}; at most 1 removal action across for_each or count planners.
// Unmodeled: attribute-level provider diffs beyond id/name, multiple removals, nested for_each maps, and replacement actions.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (ResourcePlanner.diffCountList, ResourcePlanner.diffForEachMap).
import { ResourcePlanner, type InstancePlan } from './mutants/04-for-each-churn-bug.ts';

type Key = 'a' | 'b' | 'c';
type Index = 0 | 1 | 2;

const oldMap: Record<Key, { id: string; name: string }> = {
  a: { id: '1', name: 'alpha' },
  b: { id: '2', name: 'beta' },
  c: { id: '3', name: 'gamma' },
};
const oldItems: Array<{ id: string; name: string }> = [
  { id: '1', name: 'alpha' },
  { id: '2', name: 'beta' },
  { id: '3', name: 'gamma' },
];

let lastKind: 'none' | 'forEach' | 'count' = 'none';
let lastKey: Key = 'a';
let lastIndex: Index = 0;
let updateCount: 0 | 1 | 2 = 0;
let createCount: 0 | 1 = 0;
let destroyCount: 0 | 1 = 0;
let unintendedChurn: 0 | 1 | 2 = 0;
let destroyedAddress = '';
let actions: 0 | 1 = 0;

const summarize = (plans: InstancePlan[]): void => {
  updateCount = plans.filter((p) => p.action === 'update').length as 0 | 1 | 2;
  createCount = plans.filter((p) => p.action === 'create').length as 0 | 1;
  destroyCount = plans.filter((p) => p.action === 'destroy').length as 0 | 1;
  destroyedAddress = plans.find((p) => p.action === 'destroy')?.address ?? '';
};

export const removeKey = (key: Key) => {
  if (actions >= 1) return;
  const nextMap: Record<string, { id: string; name: string }> = {};
  for (const k of Object.keys(oldMap) as Key[]) {
    if (k !== key) nextMap[k] = oldMap[k];
  }
  const result = ResourcePlanner.diffForEachMap('aws_instance', 'web', oldMap, nextMap);
  summarize(result.plans);
  unintendedChurn = result.unintendedChurnCount as 0 | 1 | 2;
  lastKind = 'forEach';
  lastKey = key;
  actions = 1;
};

export const removeAtIndex = (index: Index) => {
  if (actions >= 1) return;
  const nextItems = oldItems.filter((_, i) => i !== index);
  const result = ResourcePlanner.diffCountList('aws_instance', 'web', oldItems, nextItems);
  summarize(result.plans);
  unintendedChurn = Math.min(2, result.unintendedChurnCount) as 0 | 1 | 2;
  lastKind = 'count';
  lastIndex = index;
  actions = 1;
};

// Invariant: [Module 04 §4](../../../../modules/04-providers-resources-and-lifecycle.md#4-meta-arguments-count-vs-for_each-and-the-shifting-hazard)
// Removing one for_each key destroys only that stable address with zero churn, while removing a count index shifts
// following elements into updates and a trailing destroy when the index is not the last element.
export const stableKeysEliminateIndexShiftChurn = (): boolean => {
  if (lastKind === 'forEach') {
    return (
      updateCount === 0 &&
      createCount === 0 &&
      destroyCount === 1 &&
      unintendedChurn === 0 &&
      destroyedAddress === `aws_instance.web["${lastKey}"]`
    );
  }
  if (lastKind === 'count') {
    if (lastIndex === 0) {
      return updateCount === 2 && createCount === 0 && destroyCount === 1 && unintendedChurn === 2;
    }
    if (lastIndex === 1) {
      return updateCount === 1 && createCount === 0 && destroyCount === 1 && unintendedChurn === 1;
    }
    return updateCount === 0 && createCount === 0 && destroyCount === 1 && unintendedChurn === 0;
  }
  return true;
};
