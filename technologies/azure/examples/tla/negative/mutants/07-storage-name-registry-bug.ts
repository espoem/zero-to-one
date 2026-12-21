import { validateStorageAccountName } from '../../../lib/azure-state.ts';

// Seeded-bug mutant of StorageAccountNameRegistry: duplicate global names are accepted.
// Copied from examples/lib/azure-state.ts; only the duplicate-check return line differs.
export class StorageAccountNameRegistryBug {
  private taken = new Set<string>();

  register(name: string): { registered: boolean; reason: string } {
    const validity = validateStorageAccountName(name);
    if (!validity.valid) return { registered: false, reason: validity.reason };
    if (this.taken.has(name)) {
      // Seeded bug: duplicate global names are accepted.
      return { registered: true, reason: 'Registered' };
    }
    this.taken.add(name);
    return { registered: true, reason: 'Registered' };
  }
}
