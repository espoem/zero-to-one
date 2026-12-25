export type Random = () => number;
export type Policy = 'lru' | 'lfu';

interface Candidate {
  readonly key: string;
  readonly score: number;
}

/** The best keys to evict that were seen so far, with the best one last. */
export class EvictionPool {
  readonly #entries: Candidate[] = [];
  readonly #capacity: number;

  constructor(capacity = 16) {
    this.#capacity = capacity;
  }

  /** A higher score means a better key to evict. A full pool drops its worst entry. */
  offer(key: string, score: number): void {
    let index = this.#entries.findIndex((entry) => entry.score >= score);
    if (index === -1) index = this.#entries.length;
    if (this.#entries.length === this.#capacity) {
      if (index === 0) return;
      this.#entries.shift();
      index -= 1;
    }
    this.#entries.splice(index, 0, { key, score });
  }

  /** Takes the best key that still exists and drops the others that it meets. */
  take(exists: (key: string) => boolean): string | undefined {
    for (let entry = this.#entries.pop(); entry !== undefined; entry = this.#entries.pop()) {
      if (exists(entry.key)) return entry.key;
    }
    return undefined;
  }
}

export const newKeyFrequency = 5;

/** Counts one access. The higher the counter, the less likely it grows. It ends at 255. */
export function touchFrequency(counter: number, random: Random, logFactor = 10): number {
  if (counter === 255) return counter;
  const aboveStart = Math.max(0, counter - newKeyFrequency);
  return random() < 1 / (aboveStart * logFactor + 1) ? counter + 1 : counter;
}

/** Takes one off for each full decay period without access. */
export const decayFrequency = (counter: number, minutes: number, decayTime = 1): number =>
  decayTime === 0 ? counter : Math.max(0, counter - Math.floor(minutes / decayTime));

interface Entry<V> {
  value: V;
  /** Seconds. */
  lastAccess: number;
  frequency: number;
  position: number;
}

export interface CacheOptions {
  readonly capacity: number;
  readonly policy?: Policy;
  readonly samples?: number;
  readonly random: Random;
  /** Returns seconds. */
  readonly now: () => number;
}

/** A cache that evicts like the server: from a few random keys and a pool of earlier ones. */
export class SampledCache<V> {
  readonly #entries = new Map<string, Entry<V>>();
  /** All keys in no particular order, so that a random one can be read in one step. */
  readonly #keys: string[] = [];
  readonly #pool = new EvictionPool();
  readonly #options: Required<CacheOptions>;

  constructor(options: CacheOptions) {
    this.#options = { policy: 'lru', samples: 5, ...options };
  }

  get size(): number {
    return this.#keys.length;
  }

  has(key: string): boolean {
    return this.#entries.has(key);
  }

  get(key: string): V | undefined {
    const entry = this.#entries.get(key);
    if (entry === undefined) return undefined;
    this.#touch(entry);
    return entry.value;
  }

  /** Returns the evicted key, if there was one. */
  set(key: string, value: V): string | undefined {
    const entry = this.#entries.get(key);
    if (entry !== undefined) {
      entry.value = value;
      this.#touch(entry);
      return undefined;
    }
    const evicted = this.size === this.#options.capacity ? this.#evict() : undefined;
    this.#entries.set(key, {
      value,
      lastAccess: this.#options.now(),
      frequency: newKeyFrequency,
      position: this.#keys.length,
    });
    this.#keys.push(key);
    return evicted;
  }

  delete(key: string): boolean {
    const entry = this.#entries.get(key);
    if (entry === undefined) return false;
    this.#entries.delete(key);
    const last = this.#keys.pop();
    if (last !== undefined && last !== key) {
      this.#keys[entry.position] = last;
      const moved = this.#entries.get(last);
      if (moved !== undefined) moved.position = entry.position;
    }
    return true;
  }

  #touch(entry: Entry<V>): void {
    entry.frequency = touchFrequency(this.#frequency(entry), this.#options.random);
    entry.lastAccess = this.#options.now();
  }

  #frequency(entry: Entry<V>): number {
    return decayFrequency(entry.frequency, (this.#options.now() - entry.lastAccess) / 60);
  }

  #score(entry: Entry<V>): number {
    return this.#options.policy === 'lru'
      ? this.#options.now() - entry.lastAccess
      : 255 - this.#frequency(entry);
  }

  #evict(): string | undefined {
    const { samples, random } = this.#options;
    let victim: string | undefined;
    // invariant: every key in the pool was in the cache when it was sampled
    while (victim === undefined && this.size > 0) {
      for (let i = 0; i < samples; i += 1) {
        const key = this.#keys[Math.floor(random() * this.size)] as string;
        this.#pool.offer(key, this.#score(this.#entries.get(key) as Entry<V>));
      }
      victim = this.#pool.take((key) => this.has(key));
    }
    if (victim !== undefined) this.delete(victim);
    return victim;
  }
}
