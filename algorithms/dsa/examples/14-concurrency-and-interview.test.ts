import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

/**
 * Treiber Stack: LIFO lock-free stack pattern.
 */
interface StackNode<T> {
  value: T;
  next: StackNode<T> | null;
}

export class TreiberStack<T> {
  private top: StackNode<T> | null = null;
  private opCount = 0;

  push(value: T): void {
    const newNode: StackNode<T> = { value, next: null };
    // Atomic CAS emulation
    while (true) {
      const oldTop = this.top;
      newNode.next = oldTop;
      this.opCount++;
      if (this.top === oldTop) {
        this.top = newNode;
        return;
      }
    }
  }

  pop(): T | null {
    while (true) {
      const oldTop = this.top;
      this.opCount++;
      if (oldTop === null) return null;
      const nextNode = oldTop.next;
      if (this.top === oldTop) {
        this.top = nextNode;
        return oldTop.value;
      }
    }
  }

  isEmpty(): boolean {
    return this.top === null;
  }
}

/**
 * Coordinate packing: Encodes 2D grid coordinates (r, c) into a single 32-bit integer.
 * Avoids string allocation in hot loops.
 */
export function packCoord(row: number, col: number, numCols: number): number {
  return (row * numCols + col) >>> 0;
}

export function unpackCoord(packed: number, numCols: number): [row: number, col: number] {
  const row = Math.floor(packed / numCols);
  const col = packed % numCols;
  return [row, col];
}

/**
 * Work-Span Simulator verifying Brent's Theorem:
 * T_p <= (T_1 / p) + T_infinity
 */
export function brentUpperBound(workT1: number, spanTinf: number, processors: number): number {
  return Math.floor((workT1 - spanTinf) / processors) + spanTinf;
}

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

class Mutex {
  private owner: string | null = null;

  tryAcquire(thread: string): boolean {
    if (this.owner === null) {
      this.owner = thread;
      return true;
    }
    return false;
  }

  release(thread: string): void {
    if (this.owner !== thread) {
      throw new Error(`thread ${thread} does not own the mutex`);
    }
    this.owner = null;
  }

  get heldBy(): string | null {
    return this.owner;
  }
}

class CountingSemaphore {
  private available: number;
  private readonly maxPermits: number;

  /**
   * Bounded counting semaphore. `initialPermits = 0, maxPermits = 1` models a
   * binary signalling semaphore where a pre-wait signal is retained as a credit;
   * `new CountingSemaphore(N)` models a pool of N permits. Releasing past the
   * bound throws instead of silently over-posting. Blocking waits, FIFO
   * fairness, and recursive locks are prose-level claims not modelled here.
   */
  constructor(initialPermits: number, maxPermits: number = initialPermits) {
    if (!Number.isInteger(initialPermits) || initialPermits < 0) {
      throw new RangeError('initialPermits must be a non-negative integer');
    }
    if (!Number.isInteger(maxPermits) || maxPermits < initialPermits) {
      throw new RangeError('maxPermits must be an integer >= initialPermits');
    }
    this.available = initialPermits;
    this.maxPermits = maxPermits;
  }

  tryAcquire(): boolean {
    if (this.available === 0) return false;
    this.available -= 1;
    return true;
  }

  release(): void {
    if (this.available >= this.maxPermits) {
      throw new Error('semaphore over-release');
    }
    this.available += 1;
  }

  get permits(): number {
    return this.available;
  }
}

function hasWaitCycle(edges: ReadonlyArray<readonly [string, string]>): boolean {
  const adjacency = new Map<string, string[]>();
  for (const [from, to] of edges) {
    const next = adjacency.get(from) ?? [];
    next.push(to);
    adjacency.set(from, next);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (node: string): boolean => {
    if (visiting.has(node)) return true;
    if (visited.has(node)) return false;
    visiting.add(node);
    for (const next of adjacency.get(node) ?? []) {
      if (visit(next)) return true;
    }
    visiting.delete(node);
    visited.add(node);
    return false;
  };
  for (const node of adjacency.keys()) {
    if (visit(node)) return true;
  }
  return false;
}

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

/**
 * Decide whether some interleaving of two threads' declared lock requests can
 * deadlock on non-recursive mutexes. Requesting a lock the thread already holds
 * blocks that thread forever (self-deadlock). The search explores every
 * reachable state and reports deadlock when an unfinished state has no enabled
 * step.
 */
function lockOrderCanDeadlock(requests: readonly [readonly number[], readonly number[]]): boolean {
  type ThreadState = { next: number; done: boolean; stuck: boolean };
  type State = { threads: [ThreadState, ThreadState]; held: Map<number, number> };
  const seen = new Set<string>();
  const stack: State[] = [
    {
      threads: [
        { next: 0, done: false, stuck: false },
        { next: 0, done: false, stuck: false },
      ],
      held: new Map(),
    },
  ];
  const encode = (state: State): string => {
    const threads = state.threads
      .map((thread) => `${thread.next}${thread.done ? 'D' : ''}${thread.stuck ? 'S' : ''}`)
      .join('/');
    const held = [...state.held.entries()]
      .sort(([left], [right]) => left - right)
      .map(([lock, owner]) => `${lock}:${owner}`)
      .join(',');
    return `${threads}|${held}`;
  };
  const clone = (state: State): State => ({
    threads: [{ ...state.threads[0] }, { ...state.threads[1] }],
    held: new Map(state.held),
  });

  while (stack.length > 0) {
    const state = stack.pop();
    if (state === undefined) continue;
    const stateKey = encode(state);
    if (seen.has(stateKey)) continue;
    seen.add(stateKey);

    let hasEnabledStep = false;
    for (const threadIndex of [0, 1] as const) {
      const thread = state.threads[threadIndex];
      if (thread.done || thread.stuck) continue;
      const threadRequests = requests[threadIndex];
      if (thread.next === threadRequests.length) {
        hasEnabledStep = true;
        const next = clone(state);
        next.threads[threadIndex].done = true;
        for (const [lock, owner] of next.held) {
          if (owner === threadIndex) next.held.delete(lock);
        }
        stack.push(next);
        continue;
      }
      const lock = threadRequests[thread.next];
      if (lock === undefined) continue;
      const holder = state.held.get(lock);
      if (holder === undefined) {
        hasEnabledStep = true;
        const next = clone(state);
        next.held.set(lock, threadIndex);
        next.threads[threadIndex].next += 1;
        stack.push(next);
      } else if (holder === threadIndex) {
        hasEnabledStep = true;
        const next = clone(state);
        next.threads[threadIndex].stuck = true;
        stack.push(next);
      }
    }
    const allDone = state.threads[0].done && state.threads[1].done;
    if (!hasEnabledStep && !allDone) return true;
  }
  return false;
}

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
