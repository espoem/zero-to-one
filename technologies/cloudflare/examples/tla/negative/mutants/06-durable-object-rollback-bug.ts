// Mutant: the rollback restores a copy of the whole storage and removes the changes of other requests.
export class DurableObjectActor {
  private readonly id: string;
  private readonly storage = new Map<string, string>();
  private alarmTimestamp: number | null = null;
  private activeOperations = 0;
  private callLog: string[] = [];

  constructor(id: string) {
    this.id = id;
  }

  getId(): string {
    return this.id;
  }

  // SQLite transaction simulation
  async sqlTransaction<R>(
    operation: (tx: {
      get: (k: string) => string | undefined;
      put: (k: string, v: string) => void;
    }) => Promise<R>,
  ): Promise<R> {
    const stagedChanges = new Map<string, string>();

    const tx = {
      get: (k: string) => (stagedChanges.has(k) ? stagedChanges.get(k) : this.storage.get(k)),
      put: (k: string, v: string) => {
        stagedChanges.set(k, v);
      },
    };

    // When the operation throws, its staged changes are dropped. Changes of other requests stay.
    const backup = new Map(this.storage);
    const result = await operation(tx).catch((error: unknown) => {
      this.storage.clear();
      for (const [k, v] of backup.entries()) this.storage.set(k, v);
      throw error;
    });
    for (const [k, v] of stagedChanges.entries()) {
      this.storage.set(k, v);
    }
    return result;
  }

  getStorage(key: string): string | undefined {
    return this.storage.get(key);
  }

  setAlarm(timestamp: number): void {
    this.alarmTimestamp = timestamp;
  }

  getAlarm(): number | null {
    return this.alarmTimestamp;
  }

  deleteAlarm(): void {
    this.alarmTimestamp = null;
  }

  async runScheduledAlarm(nowMs: number, alarmHandler: () => Promise<void>): Promise<boolean> {
    if (this.alarmTimestamp !== null && nowMs >= this.alarmTimestamp) {
      const dueAt = this.alarmTimestamp;
      this.alarmTimestamp = null;
      try {
        await alarmHandler();
      } catch (error) {
        this.alarmTimestamp ??= dueAt; // The platform runs a failed alarm again.
        throw error;
      }
      return true;
    }
    return false;
  }

  /**
   * Simulates Input/Output gate concurrency:
   * While computing synchronously, input gate holds back incoming calls.
   * While awaiting external I/O (e.g. fetch), input gate opens, allowing concurrent invocation!
   */
  async executeWithGates(label: string, externalIo?: () => Promise<void>): Promise<void> {
    this.activeOperations++;
    this.callLog.push(`start:${label}:active=${this.activeOperations}`);

    try {
      // During await, input gate is unlocked
      if (externalIo) await externalIo();
    } finally {
      this.activeOperations--;
      this.callLog.push(`end:${label}:active=${this.activeOperations}`);
    }
  }

  getCallLog(): readonly string[] {
    return this.callLog;
  }
}
