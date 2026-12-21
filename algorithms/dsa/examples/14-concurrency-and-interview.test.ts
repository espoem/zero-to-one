import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  TreiberStack,
  packCoord,
  unpackCoord,
  brentUpperBound,
  Mutex,
  CountingSemaphore,
  hasWaitCycle,
  lockOrderCanDeadlock,
} from './lib/14-concurrency-and-interview.ts';

test('Module 14: Parallel Algorithms, Concurrency & Interview Patterns', async (t) => {
  await t.test('TreiberStack executes LIFO push and pop correctly', () => {
    const stack = new TreiberStack<number>();
    assert.equal(stack.pop(), null);

    stack.push(10);
    stack.push(20);
    stack.push(30);

    assert.equal(stack.pop(), 30);
    assert.equal(stack.pop(), 20);
    assert.equal(stack.pop(), 10);
    assert.equal(stack.pop(), null);
    assert.equal(stack.isEmpty(), true);
  });

  await t.test('Grid coordinate packing matches unpacking without string allocations', () => {
    const numCols = 1000;
    const testCases: [number, number][] = [
      [0, 0],
      [0, 500],
      [123, 456],
      [999, 999],
    ];

    for (const [r, c] of testCases) {
      const packed = packCoord(r, c, numCols);
      const [unpackedR, unpackedC] = unpackCoord(packed, numCols);
      assert.equal(unpackedR, r);
      assert.equal(unpackedC, c);
    }
  });

  await t.test("Brent's Theorem bound strictly respects Span Law and Work Law", () => {
    const T1 = 1000; // total work
    const Tinf = 50; // critical path span

    // On 1 processor, bound must be <= T1
    const boundP1 = brentUpperBound(T1, Tinf, 1);
    assert.equal(boundP1, T1);

    // On 10 processors
    const boundP10 = brentUpperBound(T1, Tinf, 10);
    assert.ok(boundP10 < T1);
    assert.ok(boundP10 >= Tinf); // Can never be faster than the critical path span
  });

  await t.test('Property test: Coordinate packing is an exact bijection for valid grids', () => {
    const numCols = 100;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: numCols - 1 }),
        (r, c) => {
          const packed = packCoord(r, c, numCols);
          const [unpackedR, unpackedC] = unpackCoord(packed, numCols);
          return unpackedR === r && unpackedC === c;
        },
      ),
      { seed: 42, numRuns: 100 },
    );
  });
});

test('Module 14: lost-update race and mutual exclusion with ownership', () => {
  // Naive interleaving: both threads read 5 before either writes.
  let naive = 5;
  const t1Read = naive;
  const t2Read = naive;
  naive = t1Read + 1;
  naive = t2Read + 1;
  assert.equal(naive, 6, 'lost update loses one increment');

  // Mutex serialises the read-modify-write critical section and rejects foreign release.
  const mutex = new Mutex();
  let guarded = 5;
  assert.equal(mutex.tryAcquire('T1'), true);
  assert.equal(mutex.tryAcquire('T2'), false, 'second entrant must be refused by tryAcquire');
  const read = guarded;
  guarded = read + 1;
  mutex.release('T1');
  assert.equal(guarded, 6);
  assert.equal(mutex.tryAcquire('T2'), true);
  guarded = guarded + 1;
  mutex.release('T2');
  assert.equal(guarded, 7);
  assert.throws(() => mutex.release('T2'), /does not own/);
  assert.equal(mutex.heldBy, null);
});

test('Module 14: counting semaphore conserves permits and enforces pool bound', () => {
  const semaphore = new CountingSemaphore(2);
  assert.equal(semaphore.tryAcquire(), true);
  assert.equal(semaphore.tryAcquire(), true);
  assert.equal(semaphore.permits, 0);
  assert.equal(semaphore.tryAcquire(), false, 'third holder must be rejected');
  semaphore.release();
  assert.equal(semaphore.permits, 1);
  assert.equal(semaphore.tryAcquire(), true);
  assert.equal(semaphore.permits, 0);
  semaphore.release();
  semaphore.release();
  assert.throws(() => semaphore.release(), /over-release/);

  // Property: for any trace of paired acquire/release operations on the real class,
  // permits + active = N and 0 <= permits <= N.
  fc.assert(
    fc.property(fc.array(fc.boolean(), { minLength: 0, maxLength: 60 }), (operations) => {
      const permits = 2;
      const semaphore = new CountingSemaphore(permits);
      let active = 0;
      for (const requestAcquire of operations) {
        if (requestAcquire) {
          if (semaphore.tryAcquire()) active += 1;
        } else if (active > 0) {
          active -= 1;
          semaphore.release();
        }
        assert.ok(semaphore.permits >= 0 && semaphore.permits <= permits);
        assert.equal(semaphore.permits + active, permits);
      }
    }),
    { numRuns: 100 },
  );

  // Binary signalling semaphore initialised to 0 retains a pre-wait signal as credit.
  const signal = new CountingSemaphore(0, 1);
  assert.equal(signal.tryAcquire(), false, 'no credit before the first signal');
  signal.release();
  assert.equal(signal.permits, 1, 'pre-wait signal is retained');
  assert.equal(signal.tryAcquire(), true);
  assert.equal(signal.permits, 0);
  signal.release();
  assert.equal(signal.permits, 1);
  assert.throws(() => signal.release(), /over-release/, 'a second unmatched signal over-posts');
  assert.equal(signal.permits, 1, 'the rejected signal did not change the bound');
  assert.throws(() => new CountingSemaphore(2, 1), RangeError);
  assert.throws(() => new CountingSemaphore(-1), RangeError);
});

test('Module 14: wait-for graph detects Coffman circular wait and lock ordering prevents it', () => {
  assert.equal(
    hasWaitCycle([
      ['T1', 'T2'],
      ['T2', 'T1'],
    ]),
    true,
  );
  assert.equal(
    hasWaitCycle([
      ['T1', 'T2'],
      ['T2', 'T3'],
    ]),
    false,
  );
  assert.equal(
    hasWaitCycle([
      ['T1', 'T2'],
      ['T2', 'T3'],
      ['T3', 'T1'],
    ]),
    true,
  );

  // Opposite acquisition orders can deadlock; a global ascending order cannot.
  assert.equal(
    lockOrderCanDeadlock([
      [1, 2],
      [2, 1],
    ]),
    true,
  );
  assert.equal(
    lockOrderCanDeadlock([
      [1, 2],
      [1, 2],
    ]),
    false,
  );
  // A deadlocking schedule exists even though the other thread starts with a free lock.
  assert.equal(
    lockOrderCanDeadlock([
      [1, 2],
      [3, 2, 1],
    ]),
    true,
  );
  // Re-acquiring a held non-recursive lock self-deadlocks.
  assert.equal(lockOrderCanDeadlock([[1, 1], []]), true);

  const ascending = (locks: readonly number[]): number[] => [...locks].sort((a, b) => a - b);
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.integer({ min: 0, max: 8 }), { maxLength: 4 }),
      fc.uniqueArray(fc.integer({ min: 0, max: 8 }), { maxLength: 4 }),
      (a, b) => {
        assert.equal(lockOrderCanDeadlock([ascending(a), ascending(b)]), false);
      },
    ),
    { numRuns: 100 },
  );
});
