// Seeded-bug spec: a running container is deleted without force (exit 12).
// Bounds: one container and every order of create, start, kill and delete, with and without force, at most 5 operations.
// Unmodeled: hooks that fail, the cgroups and mounts that a delete removes, and a new container with the same id.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (OciRuntimeContainer).
import { OciRuntimeContainer } from './mutants/06-oci-deletes-running.ts';

let container = new OciRuntimeContainer('c1', '/bundles/c1');
let steps = 0;
let deletedInWrongState = false;

const attempt = (operation: () => void): boolean => {
  if (steps >= 5) return false;
  steps += 1;
  try {
    operation();
    return true;
  } catch {
    return false;
  }
};

export const create = () => {
  attempt(() => container.create());
};

export const start = () => {
  attempt(() => container.start());
};

export const kill = () => {
  attempt(() => container.kill('SIGTERM'));
};

export const remove = (force: boolean) => {
  const before = container.state;
  const allowed = before === 'created' || before === 'stopped' || (force && before === 'running');
  if (attempt(() => container.delete(force)) && !allowed) deletedInWrongState = true;
};

// Invariant: [Module 06 §3](../../../../modules/06-oci-runtime-spec-and-runtimes.md#3-the-container-lifecycle-state-machine)
// A container that is still being created, or that runs, is not deleted without force, and its process has ended after a delete.
export const deleteNeedsAnEndedProcess = (): boolean =>
  !deletedInWrongState &&
  (!container.hooksRun.includes('poststop') || container.state === 'stopped');

// Invariant: [Module 06 §3](../../../../modules/06-oci-runtime-spec-and-runtimes.md#3-the-container-lifecycle-state-machine)
// A deleted container does not exist any more, so the poststop hooks run at most once.
export const poststopRunsOnce = (): boolean =>
  container.hooksRun.filter((hook) => hook === 'poststop').length <= 1;
