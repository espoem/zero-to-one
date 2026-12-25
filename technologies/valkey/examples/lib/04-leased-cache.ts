export type Lookup<V> =
  | { readonly kind: 'hit'; readonly value: V }
  /** The caller has to load the value and store it with this lease. */
  | { readonly kind: 'load'; readonly lease: number }
  /** Somebody else is loading it. */
  | { readonly kind: 'wait' };

type Entry<V> =
  | { readonly state: 'value'; readonly value: V }
  | { readonly state: 'leased'; readonly lease: number };

/** A cache in which only the holder of a valid lease may store a value. */
export class LeasedCache<V> {
  private readonly entries = new Map<string, Entry<V>>();
  private lastLease = 0;

  get(key: string): Lookup<V> {
    const entry = this.entries.get(key);
    if (entry?.state === 'value') return { kind: 'hit', value: entry.value };
    if (entry?.state === 'leased') return { kind: 'wait' };
    this.lastLease += 1;
    this.entries.set(key, { state: 'leased', lease: this.lastLease });
    return { kind: 'load', lease: this.lastLease };
  }

  /** Reads without taking a lease. */
  peek(key: string): V | undefined {
    const entry = this.entries.get(key);
    return entry?.state === 'value' ? entry.value : undefined;
  }

  /** Returns false if the lease is not valid any more. Then the value may be old. */
  store(key: string, lease: number, value: V): boolean {
    const entry = this.entries.get(key);
    if (entry?.state !== 'leased' || entry.lease !== lease) return false;
    this.entries.set(key, { state: 'value', value });
    return true;
  }

  /** For a change of the data, for a lost lease and for the end of the lifetime. */
  remove(key: string): void {
    this.entries.delete(key);
  }
}
