// Seeded-bug spec: moved block leaves the resource name unchanged, so stateRefactoringPreservesIdentity fails (exit 12).
// Bounds: one initial aws_s3_bucket legacy resource; move targets in {primary, renamed} x {root, logging}; destroy flag in {true, false}; at most 3 refactor actions.
// Unmodeled: transitive multi-hop moved chains, provider schema refresh, remote state backends, and module scoping evaluation.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (StateRefactorEngine).
import { StateRefactorEngine, type StateV4 } from './mutants/07-moved-rename-bug.ts';

const makeInitialState = (): StateV4 => ({
  format_version: '1.0',
  terraform_version: '1.17.0',
  serial: 1,
  lineage: 'refactor-lineage',
  resources: [
    {
      mode: 'managed',
      type: 'aws_s3_bucket',
      name: 'legacy',
      provider: 'provider.aws',
      instances: [
        {
          schema_version: 1,
          attributes: { bucket: 'company-logs', region: 'eu-central-1' },
        },
      ],
    },
  ],
});

const address = (
  moduleName: 'root' | 'logging',
  name: 'legacy' | 'primary' | 'renamed' | 'imported',
): string =>
  moduleName === 'root' ? `aws_s3_bucket.${name}` : `module.logging.aws_s3_bucket.${name}`;

let state: StateV4 = makeInitialState();
let currentName: 'legacy' | 'primary' | 'renamed' = 'legacy';
let currentModule: 'root' | 'logging' = 'root';
let removed: 0 | 1 = 0;
let imported: 0 | 1 = 0;
let expectedSerial: 1 | 2 | 3 | 4 = 1;
let steps: 0 | 1 | 2 | 3 = 0;
let violation = false;

export const move = (toName: 'primary' | 'renamed', toModule: 'root' | 'logging') => {
  if (steps >= 3 || removed === 1 || imported === 1) return;
  const result = StateRefactorEngine.applyMovedBlocks(state, [
    { from: address(currentModule, currentName), to: address(toModule, toName) },
  ]);
  const nextSerial = (expectedSerial + 1) as 1 | 2 | 3 | 4;
  const resource = result.state.resources[0];
  if (
    result.renames.length !== 1 ||
    result.state.serial !== nextSerial ||
    !resource ||
    resource.type !== 'aws_s3_bucket' ||
    resource.name !== toName ||
    (resource.module ?? 'root') !== (toModule === 'root' ? 'root' : 'module.logging') ||
    resource.instances[0]?.attributes['bucket'] !== 'company-logs'
  ) {
    violation = true;
  }
  state = result.state;
  currentName = toName;
  currentModule = toModule;
  expectedSerial = nextSerial;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const remove = (destroy: 'true' | 'false') => {
  if (steps >= 3 || removed === 1 || imported === 1 || currentModule !== 'root') return;
  const result = StateRefactorEngine.applyRemovedBlocks(state, [
    { from: address('root', currentName), destroy: destroy === 'true' },
  ]);
  const nextSerial = (expectedSerial + 1) as 1 | 2 | 3 | 4;
  if (
    result.droppedFromState.length !== 1 ||
    result.state.serial !== nextSerial ||
    result.state.resources.length !== 0 ||
    result.destroyedInInfra.length !== (destroy === 'true' ? 1 : 0)
  ) {
    violation = true;
  }
  state = result.state;
  removed = 1;
  expectedSerial = nextSerial;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const importResource = (toName: 'imported') => {
  if (steps >= 3 || removed !== 1 || imported === 1) return;
  const result = StateRefactorEngine.applyImport(state, [
    {
      to: address('root', toName),
      id: 'existing-production-bucket',
      provider: 'provider.aws',
      attributes: { bucket: 'company-logs' },
    },
  ]);
  const nextSerial = (expectedSerial + 1) as 1 | 2 | 3 | 4;
  const resource = result.resources[0];
  if (
    result.serial !== nextSerial ||
    result.resources.length !== 1 ||
    !resource ||
    resource.name !== toName ||
    resource.instances[0]?.attributes['id'] !== 'existing-production-bucket'
  ) {
    violation = true;
  }
  state = result;
  imported = 1;
  expectedSerial = nextSerial;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 07 §4](../../../../modules/07-module-design-and-composition.md#4-declarative-state-refactoring-with-moved-blocks)
// Moved blocks preserve resource identity and attributes while incrementing serial; removed destroy=false drops state without destroying infrastructure; import adds one resource.
export const stateRefactoringPreservesIdentity = (): boolean => {
  if (violation) return false;
  if (state.serial !== expectedSerial) return false;
  if (state.resources.length > 1) return false;
  const resource = state.resources[0];
  if (resource && resource.instances[0]?.attributes['bucket'] !== 'company-logs') return false;
  if (removed === 1 && imported === 0 && state.resources.length !== 0) return false;
  if (
    imported === 1 &&
    (state.resources.length !== 1 ||
      state.resources[0]?.instances[0]?.attributes['id'] !== 'existing-production-bucket')
  ) {
    return false;
  }
  return true;
};
