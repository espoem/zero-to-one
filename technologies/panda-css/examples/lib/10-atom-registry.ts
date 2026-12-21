// Reference model of Module 10's per-file refcounted atom registry used by watch
// mode. Each source file owns a set of atoms; the project keeps an active
// reference count per atom so that replacing one file removes only atoms that no
// other file still contributes. The bounded model in examples/tla checks this
// registry against the module's invariant.
export class ProjectAtomRegistry {
  private fileAtoms = new Map<string, Set<string>>();
  private refCounts = new Map<string, number>();

  /** Replace one file's contribution atomically: decrement old atoms, add new ones. */
  replaceFile(file: string, nextAtoms: readonly string[]): void {
    const previous = this.fileAtoms.get(file) ?? new Set<string>();
    for (const atom of previous) {
      const remaining = (this.refCounts.get(atom) ?? 0) - 1;
      if (remaining <= 0) this.refCounts.delete(atom);
      else this.refCounts.set(atom, remaining);
    }
    const next = new Set(nextAtoms);
    this.fileAtoms.set(file, next);
    for (const atom of next) {
      this.refCounts.set(atom, (this.refCounts.get(atom) ?? 0) + 1);
    }
  }

  removeFile(file: string): void {
    this.replaceFile(file, []);
  }

  isActive(atom: string): boolean {
    return (this.refCounts.get(atom) ?? 0) > 0;
  }

  refCount(atom: string): number {
    return this.refCounts.get(atom) ?? 0;
  }

  atomsOf(file: string): string[] {
    return [...(this.fileAtoms.get(file) ?? new Set<string>())].sort();
  }

  activeAtoms(): string[] {
    return [...this.refCounts.keys()].filter((atom) => this.isActive(atom)).sort();
  }
}
