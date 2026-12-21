// Seeded-bug spec: mutant accepts a duplicate global storage-account name, violating registryNamesUniqueAndValid (exit 12).
// Bounds: storage account names in {'abc', 'abcd', 'Bad!'}, at most 3 registrations. Unmodeled: Azure DNS propagation delay, deleted-name reservation windows, concurrent tenants, and real Azure naming service.
// Implementation: technologies/azure/examples/lib/azure-state.ts (StorageAccountNameRegistry, re-exported by azure-models.ts).
import { StorageAccountNameRegistryBug as StorageAccountNameRegistry } from './mutants/07-storage-name-registry-bug.ts';

let registry = new StorageAccountNameRegistry();
let attempts = 0;
let accepted: string[] = [];

export const registerName = (name: 'abc' | 'abcd' | 'Bad!') => {
  if (attempts >= 3) return;
  const result = registry.register(name);
  if (result.registered) accepted = [...accepted, name];
  attempts += 1;
};

// Invariant: [Module 07 §3.1](../../../modules/07-storage-blob-files-and-data-protection.md#31-the-rules-and-why-conventional-naming-fails) — accepted storage account names are valid lowercase alphanumeric 3-24 character names and globally unique per registry.
export const registryNamesUniqueAndValid = (): boolean => {
  for (let i = 0; i < accepted.length; i++) {
    const name = accepted[i]!;
    if (name.length < 3 || name.length > 24) return false;
    if (name === 'Bad!') return false;
    for (let j = 0; j < i; j++) {
      if (accepted[j] === name) return false;
    }
  }
  return accepted.length <= attempts && attempts <= 3;
};
