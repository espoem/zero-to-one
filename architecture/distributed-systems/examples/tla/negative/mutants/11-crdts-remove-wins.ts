/**
 * Grow-Only Counter (G-Counter).
 */
export class GCounter {
  readonly nodeId: string;
  readonly counts = new Map<string, number>();

  constructor(nodeId: string) {
    this.nodeId = nodeId;
  }

  inc(val = 1): void {
    const cur = this.counts.get(this.nodeId) ?? 0;
    this.counts.set(this.nodeId, cur + val);
  }

  value(): number {
    let sum = 0;
    for (const v of this.counts.values()) sum += v;
    return sum;
  }

  static merge(a: GCounter, b: GCounter): GCounter {
    const res = new GCounter('merged');
    const allKeys = new Set([...a.counts.keys(), ...b.counts.keys()]);
    for (const k of allKeys) {
      const vA = a.counts.get(k) ?? 0;
      const vB = b.counts.get(k) ?? 0;
      res.counts.set(k, Math.max(vA, vB));
    }
    return res;
  }
}

/**
 * Observed-Remove Set (OR-Set) with Add-Wins semantics.
 */
export class ORSet<T> {
  // Map element -> Set of unique tags
  readonly addSet = new Map<T, Set<string>>();
  readonly tombstoneSet = new Set<string>();

  add(elem: T, tag: string): void {
    let tags = this.addSet.get(elem);
    if (!tags) {
      tags = new Set();
      this.addSet.set(elem, tags);
    }
    tags.add(tag);
  }

  remove(elem: T): void {
    const tags = this.addSet.get(elem);
    if (tags) {
      for (const tag of tags) {
        this.tombstoneSet.add(tag);
      }
    }
  }

  has(elem: T): boolean {
    const tags = this.addSet.get(elem);
    if (!tags) return false;
    // Mutant bug: treats any tombstoned tag as removing the entire element (remove-wins).
    for (const tag of tags) {
      if (this.tombstoneSet.has(tag)) return false;
    }
    return tags.size > 0;
  }

  merge(other: ORSet<T>): void {
    // Union addSets
    for (const [elem, tags] of other.addSet.entries()) {
      let myTags = this.addSet.get(elem);
      if (!myTags) {
        myTags = new Set();
        this.addSet.set(elem, myTags);
      }
      for (const t of tags) myTags.add(t);
    }
    // Union tombstones
    for (const t of other.tombstoneSet) {
      this.tombstoneSet.add(t);
    }
  }
}
