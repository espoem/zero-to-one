/**
 * Treiber Stack: LIFO lock-free stack pattern.
 */
export interface StackNode<T> {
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

export class Mutex {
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

export class CountingSemaphore {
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

export function hasWaitCycle(edges: ReadonlyArray<readonly [string, string]>): boolean {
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

/**
 * Decide whether some interleaving of two threads' declared lock requests can
 * deadlock on non-recursive mutexes. Requesting a lock the thread already holds
 * blocks that thread forever (self-deadlock). The search explores every
 * reachable state and reports deadlock when an unfinished state has no enabled
 * step.
 */
export function lockOrderCanDeadlock(
  requests: readonly [readonly number[], readonly number[]],
): boolean {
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
