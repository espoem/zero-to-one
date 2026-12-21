/**
 * Bounded LRU cache supporting Write-Through (write-allocate) and Write-Around (no-write-allocate).
 */
export class BoundedPolicyCache<V> {
  private readonly entries = new Map<string, V>();
  private readonly capacity: number;
  private readonly db: Map<string, V>;
  readonly policy: 'write-through' | 'write-around';
  dbReads = 0;
  dbWrites = 0;
  cacheHits = 0;
  cacheMisses = 0;

  constructor(capacity: number, db: Map<string, V>, policy: 'write-through' | 'write-around') {
    this.capacity = capacity;
    this.db = db;
    this.policy = policy;
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  peek(key: string): V | undefined {
    return this.entries.get(key);
  }

  private touch(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  read(key: string): V | undefined {
    const cached = this.entries.get(key);
    if (cached !== undefined) {
      this.cacheHits++;
      this.touch(key, cached);
      return cached;
    }
    this.cacheMisses++;
    this.dbReads++;
    const fromDb = this.db.get(key);
    if (fromDb !== undefined) this.touch(key, fromDb);
    return fromDb;
  }

  write(key: string, value: V): void {
    this.dbWrites++;
    this.db.set(key, value);
    if (this.policy === 'write-through') {
      this.touch(key, value);
    } else {
      // Write-around bypasses cache on write (no-write-allocate) and invalidates any stale copy.
      this.entries.delete(key);
    }
  }
}

/**
 * Single-flight request coalescer collapsing N concurrent misses on the same key into 1 load.
 */
export class SingleFlightCache<V> {
  private readonly store = new Map<string, V>();
  private readonly inflight = new Map<string, Promise<V>>();
  dbLoads = 0;

  async get(key: string, loader: (k: string) => Promise<V>): Promise<V> {
    const hit = this.store.get(key);
    if (hit !== undefined) return hit;

    let pending = this.inflight.get(key);
    if (!pending) {
      pending = (async () => {
        this.dbLoads++;
        const value = await loader(key);
        this.store.set(key, value);
        return value;
      })().finally(() => {
        this.inflight.delete(key);
      });
      this.inflight.set(key, pending);
    }
    return pending;
  }
}

/**
 * Exclusive lock manager maintaining a directed Wait-For Graph (waiter -> holder) for cycle detection.
 */
export class WaitForLockManager {
  private readonly holders = new Map<string, string>();
  private readonly waitingFor = new Map<string, Set<string>>();

  /**
   * Attempts to acquire exclusive lock on `resource` for `txn`.
   * Returns true if acquired, or false if blocked (recording Wait-For Graph edge txn -> holder).
   */
  acquire(txn: string, resource: string): boolean {
    const owner = this.holders.get(resource);
    if (owner === undefined || owner === txn) {
      this.holders.set(resource, txn);
      return true;
    }
    let edges = this.waitingFor.get(txn);
    if (!edges) {
      edges = new Set<string>();
      this.waitingFor.set(txn, edges);
    }
    edges.add(owner);
    return false;
  }

  /** Releases all locks held by `txn` and clears its outgoing/incoming Wait-For Graph edges. */
  abort(txn: string): void {
    for (const [resource, owner] of this.holders) {
      if (owner === txn) this.holders.delete(resource);
    }
    this.waitingFor.delete(txn);
    for (const edges of this.waitingFor.values()) {
      edges.delete(txn);
    }
  }

  /** Returns the first directed cycle found in the Wait-For Graph, or null if deadlock-free. */
  detectCycle(): string[] | null {
    const state = new Map<string, 'visiting' | 'visited'>();
    const stack: string[] = [];

    const dfs = (node: string): string[] | null => {
      state.set(node, 'visiting');
      stack.push(node);

      for (const next of this.waitingFor.get(node) ?? []) {
        const nextState = state.get(next);
        if (nextState === 'visiting') {
          const cycleStart = stack.indexOf(next);
          return [...stack.slice(cycleStart), next];
        }
        if (nextState === undefined) {
          const cycle = dfs(next);
          if (cycle) return cycle;
        }
      }

      stack.pop();
      state.set(node, 'visited');
      return null;
    };

    for (const node of this.waitingFor.keys()) {
      if (state.get(node) === undefined) {
        const cycle = dfs(node);
        if (cycle) return cycle;
      }
    }
    return null;
  }
}
