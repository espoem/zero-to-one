// Faithful copy of ListQueue from technologies/redis/examples/ts/lib/streams.ts
// with one seeded bug: lmove pops from the source but never pushes to the destination.
export class ListQueue {
  lists = new Map<string, string[]>();
  private l(name: string): string[] {
    if (!this.lists.has(name)) this.lists.set(name, []);
    return this.lists.get(name)!;
  }
  lpush(name: string, v: string): void {
    this.l(name).unshift(v);
  }
  /** Atomic move of the tail of `src` to the head of `dst` (LMOVE src dst RIGHT LEFT). */
  lmove(src: string, _dst: string): string | null {
    const v = this.l(src).pop();
    if (v === undefined) return null;
    // seeded bug: popped item is never pushed to the destination list
    return v;
  }
  /** Plain RPOP: the item exists only in the worker's memory afterwards. */
  rpop(src: string): string | null {
    return this.l(src).pop() ?? null;
  }
  lrem(name: string, v: string): number {
    const list = this.l(name);
    const i = list.indexOf(v);
    if (i < 0) return 0;
    list.splice(i, 1);
    return 1;
  }
  len(name: string): number {
    return this.l(name).length;
  }
}
