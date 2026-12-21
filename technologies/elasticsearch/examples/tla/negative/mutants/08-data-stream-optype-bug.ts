// Seeded-bug copy of backingIndexName and DataStream from examples/lib/lifecycle.ts: index() accepts op_type=index.

export type Doc = Record<string, unknown>;
export function backingIndexName(stream: string, generation: number, date: Date): string {
  const d = date.toISOString().slice(0, 10).replace(/-/g, '.');
  return `.ds-${stream}-${d}-${String(generation).padStart(6, '0')}`;
}

export class DataStreamOpTypeBug {
  readonly name: string;
  generation = 1;
  backing: { name: string; docs: Map<string, Doc>; createdAt: number; rolledOverAt?: number }[] =
    [];
  private nextId = 0;

  constructor(name: string, now: number) {
    this.name = name;
    this.backing.push({
      name: backingIndexName(name, 1, new Date(now)),
      docs: new Map(),
      createdAt: now,
    });
  }

  get writeIndex() {
    return this.backing.at(-1)!;
  }

  /** Data streams are append-only: op_type must be create, and @timestamp is required. */
  index(doc: Doc, opType: 'create' | 'index' = 'create', id?: string): string {
    // Seeded bug: accepts op_type=index on a data stream.
    if (doc['@timestamp'] === undefined)
      throw new Error(
        'document_parsing_exception: data stream timestamp field [@timestamp] is missing',
      );
    const _id = id ?? `auto-${this.nextId++}`;
    if (this.backing.some((b) => b.docs.has(_id)))
      throw new Error('version_conflict_engine_exception: document already exists');
    this.writeIndex.docs.set(_id, doc);
    return _id;
  }

  rollover(now: number): string {
    this.writeIndex.rolledOverAt = now;
    this.generation++;
    const name = backingIndexName(this.name, this.generation, new Date(now));
    this.backing.push({ name, docs: new Map(), createdAt: now });
    return name;
  }

  search(pred: (d: Doc) => boolean = () => true): Doc[] {
    return this.backing.flatMap((b) => [...b.docs.values()].filter(pred));
  }
}
