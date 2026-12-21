// Seeded-bug spec: mutant retention ignores minCount, violating retentionKeepsMinCount (exit 12).
// Bounds: 3 snapshots ('s1', 's2', 's3') with files from {'f1', 'f2', 'f3', 'f4'}, at most 4 transitions (seed, deleteSnapshot, applyRetention). Unmodeled: shard-level manifests, concurrent snapshots, repository verification, and SLM scheduling.
// Implementation: technologies/elasticsearch/examples/lib/ops.ts (Repository).
import { RepositoryRetentionBug as Repository } from './mutants/11-repository-retention-bug.ts';

let repo = new Repository();
let steps = 0;
let seeded = false;
let retentionOk = true;

export const seed = () => {
  if (seeded || steps >= 4) return;
  repo.snapshot('s1', ['f1', 'f2'], 1);
  repo.snapshot('s2', ['f2', 'f3'], 2);
  repo.snapshot('s3', ['f3', 'f4'], 3);
  seeded = true;
  steps += 1;
};

export const deleteSnapshot = (name: 's1' | 's2') => {
  if (!seeded || steps >= 4) return;
  repo.delete(name);
  steps += 1;
};

export const applyRetention = () => {
  if (!seeded || steps >= 4) return;
  const before = repo.snapshots.length;
  repo.applyRetention(3, 0, 2, 5);
  if (repo.snapshots.length < Math.min(2, before)) retentionOk = false;
  steps += 1;
};

// Invariant: [Module 11 §6.1](../../../modules/11-operations-security-and-upgrades.md#61-repositories-and-snapshots)
// Deleting a snapshot removes only blobs no remaining snapshot references.
export const sharedBlobsSurviveDeletion = (): boolean => {
  for (const snap of repo.snapshots) {
    for (const file of snap.files) {
      if (!repo.blobs.has(file)) return false;
    }
  }
  return true;
};

// Invariant: [Module 11 §6.2](../../../modules/11-operations-security-and-upgrades.md#62-snapshot-lifecycle-management-slm)
// Retention never deletes below the configured minimum snapshot count.
export const retentionKeepsMinCount = (): boolean => retentionOk;
