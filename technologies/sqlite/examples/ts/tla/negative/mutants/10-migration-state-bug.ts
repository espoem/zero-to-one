// Pure migration state machine (Module 10 §5): a failed migration must roll back its version bump.
export class MigrationStateBug {
  userVersion = 0;
  appliedCount = 0;
  failedAttempts = 0;
  lockHolder = '';
  target: number;

  constructor(target: number) {
    this.target = target;
  }

  /** BEGIN IMMEDIATE: only one process may hold the write lock; returns false if busy. */
  beginImmediate(worker: string): boolean {
    if (this.lockHolder !== '') return false;
    this.lockHolder = worker;
    return true;
  }

  /**
   * Run one migration under the write lock. A failure rolls back DDL and the version bump together.
   * Invariant: a failed attempt never advances userVersion.
   */
  runMigration(worker: string, succeeds: boolean): void {
    if (this.lockHolder !== worker) return;
    if (this.userVersion >= this.target) {
      this.lockHolder = '';
      return;
    }
    if (succeeds) {
      this.userVersion += 1;
      this.appliedCount += 1;
    } else {
      // Seeded bug: a failed migration leaves its version bump behind.
      this.userVersion += 1;
      this.failedAttempts += 1;
    }
    this.lockHolder = '';
  }

  versionMatchesSchema(): boolean {
    return this.userVersion === this.appliedCount && this.userVersion <= this.target;
  }
}
