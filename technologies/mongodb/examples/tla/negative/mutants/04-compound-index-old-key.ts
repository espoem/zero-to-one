// Seeded bug: identical to ../../../lib/04-compound-index.ts except that put() keeps the old entries of a changed document.
import type { Document, Value } from '../../../lib/01-bson-format.ts';
import { compareValues } from '../../../lib/01-value-order.ts';
import { applyUpdate } from '../../../lib/02-document-update.ts';

export interface IndexField {
  readonly path: string;
  readonly direction: 1 | -1;
}

/** An inclusive range of values. A missing end means that the range is open there. */
export interface Range {
  readonly low?: Value;
  readonly high?: Value;
}

interface Entry {
  readonly key: readonly Value[];
  readonly id: number;
}

export interface ScanResult {
  readonly ids: readonly number[];
  readonly examined: number;
}

/** The value under a path, and the first array on the way to it. */
function look(document: Document, path: string): { value: Value; arrayAt?: string } {
  let value: Value | undefined = document;
  let seen = '';
  for (const part of path.split('.')) {
    value = value !== null && typeof value === 'object' ? (value as Document)[part] : undefined;
    seen = seen === '' ? part : `${seen}.${part}`;
    if (Array.isArray(value)) return { value, arrayAt: seen };
  }
  return { value: value ?? null };
}

/** The keys of one document. An array gives one key for each item. Arrays in arrays are not covered. */
export function keysOf(document: Document, fields: readonly IndexField[]): Value[][] {
  const found = fields.map((field) => look(document, field.path));
  const arrays = new Set(found.map((f) => f.arrayAt).filter((path) => path !== undefined));
  if (arrays.size > 1) throw new Error(`cannot index parallel arrays: ${[...arrays].join(', ')}`);
  const [path] = arrays;
  if (path === undefined) return [found.map((f) => f.value)];
  const items = look(document, path).value as Value[];
  if (items.length === 0) return keysOf(applyUpdate(document, { $unset: { [path]: '' } }), fields);
  // invariant: one item stands in for the array, so all fields of a key come from the same item
  const keys = items.flatMap((item) =>
    keysOf(applyUpdate(document, { $set: { [path]: item } }), fields),
  );
  return keys.filter((key, i) => keys.findIndex((other) => compareValues(other, key) === 0) === i);
}

/** A sorted list of keys. The server uses a B-tree for the same order. */
export class CompoundIndexBug {
  private readonly fields: readonly IndexField[];
  private readonly unique: boolean;
  private entries: readonly Entry[] = [];

  constructor(fields: readonly IndexField[], unique = false) {
    this.fields = fields;
    this.unique = unique;
  }

  get size(): number {
    return this.entries.length;
  }

  /** Adds or replaces the entries of a document. */
  put(id: number, document: Document): void {
    const others = this.entries.filter((entry) => entry.id !== id);
    const added = keysOf(document, this.fields).map((key) => ({ key, id }));
    if (
      this.unique &&
      added.some((a) => others.some((o) => this.compareKeys(a.key, o.key) === 0))
    ) {
      throw new Error('duplicate key');
    }
    this.entries = [...this.entries, ...added].toSorted(
      (a, b) => this.compareKeys(a.key, b.key) || a.id - b.id,
    );
  }

  remove(id: number): void {
    this.entries = this.entries.filter((entry) => entry.id !== id);
  }

  /** Reads the keys inside all ranges, and jumps over keys that cannot match. */
  scan(ranges: readonly Range[]): ScanResult {
    const ids: number[] = [];
    let examined = 0;
    let at = this.seek([], ranges, 0);
    while (at < this.entries.length) {
      const { key, id } = this.entries[at]!;
      examined += 1;
      // invariant: ids contains every match before `at`, in the order of the index
      const i = this.fields.findIndex((_, f) => this.side(f, key[f]!, ranges[f]) !== 0);
      if (i === -1) {
        ids.push(id);
        at += 1;
      } else if (this.side(i, key[i]!, ranges[i]) < 0) {
        at = this.seek(key.slice(0, i), ranges, at + 1);
      } else {
        // Go on with the next value of an earlier field that has not reached its end.
        let length = i;
        while (length > 0 && this.isAt('end', length - 1, key, ranges)) length -= 1;
        if (length === 0) break;
        at = this.next(at, (entry) => this.comparePrefix(entry.key, key, length) > 0);
      }
    }
    return { ids: [...new Set(ids)], examined };
  }

  private isAt(
    edge: 'start' | 'end',
    field: number,
    key: readonly Value[],
    ranges: readonly Range[],
  ): boolean {
    const usesLow = (edge === 'start') === (this.fields[field]!.direction === 1);
    const bound = usesLow ? ranges[field]?.low : ranges[field]?.high;
    return bound !== undefined && compareValues(key[field]!, bound) === 0;
  }

  /** -1 before the range, 0 inside, 1 after it, in the direction of the field. */
  private side(field: number, value: Value, range: Range | undefined): number {
    const { direction } = this.fields[field]!;
    if (range?.low !== undefined && compareValues(value, range.low) < 0) return -direction;
    if (range?.high !== undefined && compareValues(value, range.high) > 0) return direction;
    return 0;
  }

  /** The first entry from `from` on that has reached the start of the ranges under a prefix. */
  private seek(prefix: readonly Value[], ranges: readonly Range[], from: number): number {
    return this.next(from, ({ key }) => {
      const order = this.comparePrefix(key, prefix, prefix.length);
      if (order !== 0) return order > 0;
      for (let f = prefix.length; f < this.fields.length; f++) {
        if (this.side(f, key[f]!, ranges[f]) < 0) return false;
        if (!this.isAt('start', f, key, ranges)) return true;
      }
      return true;
    });
  }

  /** Binary search for the first entry from `from` on that fulfils a condition. */
  private next(from: number, fulfils: (entry: Entry) => boolean): number {
    let low = from;
    let high = this.entries.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (fulfils(this.entries[middle]!)) high = middle;
      else low = middle + 1;
    }
    return low;
  }

  private comparePrefix(a: readonly Value[], b: readonly Value[], length: number): number {
    for (let i = 0; i < length; i++) {
      const order = compareValues(a[i]!, b[i]!) * this.fields[i]!.direction;
      if (order !== 0) return order;
    }
    return 0;
  }

  private compareKeys(a: readonly Value[], b: readonly Value[]): number {
    return this.comparePrefix(a, b, this.fields.length);
  }
}
