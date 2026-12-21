import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DistributedLockQueue } from './lib/08-lock-queue.ts';

export { DistributedLockQueue };

describe('Module 08: Distributed Coordination & Fair Lock Queues', () => {
  test('Sequential lock queue guarantees FIFO fairness without thundering herds', () => {
    const lock = new DistributedLockQueue();

    // Client 1 acquires lock immediately
    const l1 = lock.acquire('client_1');
    assert.equal(l1.acquiredImmediately, true);
    assert.equal(lock.currentHolder, 'client_1');

    // Client 2 requests lock, gets queued
    const l2 = lock.acquire('client_2');
    assert.equal(l2.acquiredImmediately, false);

    // Client 3 requests lock, gets queued
    const l3 = lock.acquire('client_3');
    assert.equal(l3.acquiredImmediately, false);

    let client2Woken = false;
    let client3Woken = false;

    // Client 2 watches Client 1; Client 3 watches Client 2
    lock.watchPredecessor('client_2', () => {
      client2Woken = true;
    });
    lock.watchPredecessor('client_3', () => {
      client3Woken = true;
    });

    // Client 1 releases lock
    lock.release('client_1');

    // ONLY Client 2 should be woken up; Client 3 must stay asleep!
    assert.equal(client2Woken, true);
    assert.equal(client3Woken, false);
    assert.equal(lock.currentHolder, 'client_2');

    // Client 2 releases lock -> Now Client 3 is woken up!
    lock.release('client_2');
    assert.equal(client3Woken, true);
    assert.equal(lock.currentHolder, 'client_3');
  });
});
