// Faithful copy of MemoryCgroupController from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: the group is charged for an allocation that failed.
export class MemoryCgroupController {
  public limitBytes: number;
  public currentBytes = 0;
  public oomKills = 0;

  constructor(limitBytes: number) {
    this.limitBytes = limitBytes;
  }

  public allocate(bytes: number): { success: boolean; oomKilled: boolean; exitCode: number } {
    if (this.currentBytes + bytes > this.limitBytes) {
      this.oomKills++;
      this.currentBytes += bytes;
      return { success: false, oomKilled: true, exitCode: 137 };
    }
    this.currentBytes += bytes;
    return { success: true, oomKilled: false, exitCode: 0 };
  }

  public free(bytes: number): void {
    this.currentBytes = Math.max(0, this.currentBytes - bytes);
  }
}
