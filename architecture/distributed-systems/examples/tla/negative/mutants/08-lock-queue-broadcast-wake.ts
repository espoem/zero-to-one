/**
 * Fair Lock Queue (ZooKeeper Sequential Node Pattern).
 */
export class DistributedLockQueue {
  private sequenceCounter = 0;
  private readonly queue: { clientId: string; seq: number }[] = [];
  private readonly notifications = new Map<string, () => void>();

  acquire(clientId: string): { acquiredImmediately: boolean; seq: number } {
    this.sequenceCounter++;
    const seq = this.sequenceCounter;
    this.queue.push({ clientId, seq });

    if (this.queue[0]?.clientId === clientId) {
      return { acquiredImmediately: true, seq };
    }

    return { acquiredImmediately: false, seq };
  }

  // Register watch on the preceding client in the queue
  watchPredecessor(clientId: string, onWakeup: () => void): boolean {
    const idx = this.queue.findIndex((e) => e.clientId === clientId);
    if (idx <= 0) return false;
    const predecessor = this.queue[idx - 1]!;
    this.notifications.set(predecessor.clientId, onWakeup);
    return true;
  }

  release(clientId: string): boolean {
    if (this.queue.length === 0 || this.queue[0]?.clientId !== clientId) {
      return false; // Not lock holder
    }

    this.queue.shift(); // Remove current lock holder
    // Mutant bug: broadcasts wakeup to all registered waiters (thundering herd).
    for (const [key, wakeup] of this.notifications.entries()) {
      this.notifications.delete(key);
      wakeup();
    }
    return true;
  }

  get currentHolder(): string | null {
    return this.queue[0]?.clientId ?? null;
  }
}
