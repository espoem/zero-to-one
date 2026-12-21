// Faithful copy of ReservationPool from architecture/system-design/examples/lib/hello-interview-models.ts
// with one seeded bug: claim() omits the expiresAt <= now filter when selecting units.
interface PoolUnit {
  id: number;
  expiresAt: number;
}

export class ReservationPool {
  readonly #units: PoolUnit[] = [];
  #nextId = 1;
  readonly cap: number;
  readonly holdMs: number;

  constructor(cap: number, holdMs: number) {
    if (cap <= 0) throw new RangeError('cap must be positive');
    this.cap = cap;
    this.holdMs = holdMs;
  }

  size(now: number): number {
    void now;
    return this.#units.length;
  }

  available(now: number): number {
    return this.#units.filter((u) => u.expiresAt <= now).length;
  }

  claim(qty: number, now: number): number[] | null {
    if (qty <= 0) throw new RangeError('qty must be positive');
    const free = this.#units.filter((u) => u.expiresAt <= now);
    if (free.length < qty) {
      const refill = Math.min(this.cap - this.#units.length, qty - free.length);
      for (let i = 0; i < refill; i += 1) {
        this.#units.push({ id: this.#nextId, expiresAt: 0 });
        this.#nextId += 1;
      }
    }
    // Seeded bug: selects from all units instead of only expired/free units.
    const available = this.#units;
    if (available.length < qty) return null;
    const claimed = available.slice(0, qty);
    for (const u of claimed) u.expiresAt = now + this.holdMs;
    return claimed.map((u) => u.id);
  }
}
