// Seeded failure: mutant wakes all registered waiters on release instead of only the immediate successor.
// Bounds: 3 sequential clients ('c1', 'c2', 'c3') enqueuing in order; predecessor watches registered
// for 'c2'->'c1' and 'c3'->'c2'; releasing at most twice.
// Unmodeled: client session expiry before release, network watch delivery delays, and re-entrancy.
import { DistributedLockQueue } from './mutants/08-lock-queue-broadcast-wake.ts';

let lock = new DistributedLockQueue();
let phase = 0;
let c2Woken = false;
let c3Woken = false;

export function enqueueAndWatch(): void {
  if (phase !== 0) return;
  lock.acquire('c1');
  lock.acquire('c2');
  lock.acquire('c3');
  lock.watchPredecessor('c2', () => {
    c2Woken = true;
  });
  lock.watchPredecessor('c3', () => {
    c3Woken = true;
  });
  phase = 1;
}

export function releaseC1(): void {
  if (phase !== 1) return;
  lock.release('c1');
  phase = 2;
}

export function releaseC2(): void {
  if (phase !== 2) return;
  lock.release('c2');
  phase = 3;
}

// Invariant: [Module 08 §5](../../../modules/08-distributed-coordination-and-locks.md#5-coordination-primitives-in-etcd-and-zookeeper)
// FIFO sequential lock release wakes only the immediate successor: after c1 releases, c2 is woken
// and holds the lock while c3 stays asleep; c3 wakes only after c2 releases.
export function fifoWakeupNoHerd(): boolean {
  if (phase === 0) return lock.currentHolder === null && !c2Woken && !c3Woken;
  if (phase === 1) return lock.currentHolder === 'c1' && !c2Woken && !c3Woken;
  if (phase === 2) return lock.currentHolder === 'c2' && c2Woken && !c3Woken;
  return lock.currentHolder === 'c3' && c2Woken && c3Woken;
}
