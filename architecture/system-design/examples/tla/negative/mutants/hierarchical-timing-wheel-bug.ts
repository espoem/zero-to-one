// Faithful copy of HierarchicalTimingWheel from architecture/system-design/examples/lib/message-queue-models.ts
// with one seeded bug: tick() skips cascading level1 buckets into level0 on wraparound.
export interface ScheduledTask {
  readonly id: string;
  readonly dueTick: number;
  readonly payload: string;
}

export class HierarchicalTimingWheel {
  private readonly wheelSize: number;
  private readonly level0: ScheduledTask[][];
  private readonly level1: ScheduledTask[][];
  private currentTick = 0;

  constructor(wheelSize = 16) {
    if (wheelSize < 2) throw new RangeError('wheelSize must be >= 2');
    this.wheelSize = wheelSize;
    this.level0 = Array.from({ length: wheelSize }, () => []);
    this.level1 = Array.from({ length: wheelSize }, () => []);
  }

  schedule(id: string, delayTicks: number, payload: string): void {
    if (!Number.isInteger(delayTicks) || delayTicks < 1) {
      throw new RangeError('delayTicks must be a positive integer');
    }
    const maxSpan = this.wheelSize * this.wheelSize - 1;
    if (delayTicks > maxSpan) {
      throw new RangeError(`delayTicks ${delayTicks} exceeds two-level wheel capacity ${maxSpan}`);
    }
    const task: ScheduledTask = { id, dueTick: this.currentTick + delayTicks, payload };
    this.insert(task);
  }

  private insert(task: ScheduledTask): void {
    const remaining = task.dueTick - this.currentTick;
    if (remaining < this.wheelSize) {
      const slot = task.dueTick % this.wheelSize;
      this.level0[slot]?.push(task);
    } else {
      const coarseSlot = Math.floor(task.dueTick / this.wheelSize) % this.wheelSize;
      this.level1[coarseSlot]?.push(task);
    }
  }

  tick(): ScheduledTask[] {
    this.currentTick++;
    const fineSlot = this.currentTick % this.wheelSize;
    // Seeded bug: omits level1 -> level0 cascade when fineSlot === 0.
    const due = this.level0[fineSlot] ?? [];
    this.level0[fineSlot] = [];
    return due;
  }
}
