// Expected failure: exit 12 (violates registryMatchesReferenceCounts because the mutant never decrements stale atoms).
// Bounds: two files ('a', 'b'), three atoms ('x', 'y', 'z'), contribution choices {none, x, y, z, xy, xz, yz}, at most 3 replace actions.
// Unmodeled: watch events other than atomic file replacement, atom encoding, hash collisions, CSS emission, and more than two files or three atoms.
// Implementation: technologies/panda-css/examples/lib/10-atom-registry.ts (ProjectAtomRegistry).
import { ProjectAtomRegistry } from './mutants/10-atom-registry-bug.ts';

type FileId = 'a' | 'b';
type Contribution = 'none' | 'x' | 'y' | 'z' | 'xy' | 'xz' | 'yz';

let registry = new ProjectAtomRegistry();
let steps = 0;

const atomsFor = (choice: Contribution): string[] => {
  if (choice === 'none') return [];
  if (choice === 'x') return ['x'];
  if (choice === 'y') return ['y'];
  if (choice === 'z') return ['z'];
  if (choice === 'xy') return ['x', 'y'];
  if (choice === 'xz') return ['x', 'z'];
  return ['y', 'z'];
};

export const replaceFile = (file: FileId, choice: Contribution) => {
  if (steps >= 3) return;
  registry.replaceFile(file, atomsFor(choice));
  steps += 1;
};

// Invariant: [Module 10 §10.7.2](../../../modules/10-compiler-internals-and-debugging.md#1072-the-per-file-refcounted-atom-registry) — an atom is active exactly when its reference count is positive, and each atom's count equals the number of files whose current contribution contains it.
export const registryMatchesReferenceCounts = (): boolean => {
  if (steps > 3) return false;
  for (const atom of ['x', 'y', 'z']) {
    const active = registry.isActive(atom);
    const count = registry.refCount(atom);
    if (active !== count > 0) return false;
    const holders =
      registry.atomsOf('a').filter((entry) => entry === atom).length +
      registry.atomsOf('b').filter((entry) => entry === atom).length;
    if (count !== holders) return false;
  }
  return true;
};
