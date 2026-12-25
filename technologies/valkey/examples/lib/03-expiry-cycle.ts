export interface CycleOptions {
  /** Keys that one round looks at. */
  readonly keysPerRound?: number;
  /** The cycle goes on while a larger share than this was expired, in percent. */
  readonly acceptableStale?: number;
  /** Stands for the time limit of the server. */
  readonly maxRounds?: number;
}

export interface CycleResult {
  readonly rounds: number;
  readonly expired: number;
  readonly hitLimit: boolean;
}

/** Keys with an expiry time that are removed when somebody reads them or by a cycle. */
export class ExpiringKeys {
  /** Slots like in a hash table. A removed key leaves an empty slot. */
  readonly #slots: ({ readonly key: string; expiresAt: number } | undefined)[] = [];
  readonly #position = new Map<string, number>();
  #cursor = 0;

  /** Keys in memory, also those that are expired but not removed yet. */
  get stored(): number {
    return this.#position.size;
  }

  set(key: string, expiresAt: number): void {
    const known = this.#position.get(key);
    if (known !== undefined) {
      this.#slots[known] = { key, expiresAt };
      return;
    }
    this.#position.set(key, this.#slots.length);
    this.#slots.push({ key, expiresAt });
  }

  /** Expiry on access: an expired key is never visible, whether it is still stored or not. */
  has(key: string, now: number): boolean {
    const position = this.#position.get(key);
    const entry = position === undefined ? undefined : this.#slots[position];
    if (entry === undefined) return false;
    if (now <= entry.expiresAt) return true;
    this.#remove(key);
    return false;
  }

  /** Expiry in the background: goes on where the last cycle stopped. */
  cycle(now: number, options: CycleOptions = {}): CycleResult {
    const { keysPerRound = 20, acceptableStale = 10, maxRounds = 16 } = options;
    let expired = 0;
    // invariant: expired keys were removed in this cycle, and no key was removed before its time
    for (let rounds = 1; rounds <= maxRounds; rounds += 1) {
      let sampled = 0;
      let found = 0;
      let done = this.#slots.length === 0;
      while (sampled < keysPerRound && !done) {
        const entry = this.#slots[this.#cursor];
        if (entry !== undefined) {
          sampled += 1;
          if (now > entry.expiresAt) {
            this.#remove(entry.key);
            found += 1;
          }
        }
        this.#cursor = (this.#cursor + 1) % this.#slots.length;
        done = this.#cursor === 0;
      }
      expired += found;
      if (done || found * 100 <= acceptableStale * sampled) {
        return { rounds, expired, hitLimit: false };
      }
    }
    return { rounds: maxRounds, expired, hitLimit: true };
  }

  #remove(key: string): void {
    const position = this.#position.get(key);
    if (position === undefined) return;
    this.#position.delete(key);
    this.#slots[position] = undefined;
  }
}
