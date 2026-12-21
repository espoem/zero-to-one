// Faithful copy of PairMatchStore from architecture/system-design/examples/lib/hello-interview-models.ts
// with one seeded bug: swipe() drops the !this.#matched.has(key) guard and re-reports existing matches.
import { pairKey } from '../../../lib/hello-interview-models.ts';

export class PairMatchStore {
  readonly #likes = new Set<string>();
  readonly #matched = new Set<string>();

  swipe(actor: string, target: string, like: boolean): { matched: boolean } {
    if (actor === target) throw new RangeError('self-swipe is invalid');
    if (!like) return { matched: false };
    const key = pairKey(actor, target);
    const directed = `${actor}\u0000${target}`;
    this.#likes.add(directed);
    const reciprocal = this.#likes.has(`${target}\u0000${actor}`);
    if (reciprocal) {
      // Seeded bug: reports matched again for already-recorded pairs.
      this.#matched.add(key);
      return { matched: true };
    }
    return { matched: false };
  }

  matchCount(): number {
    return this.#matched.size;
  }
}
