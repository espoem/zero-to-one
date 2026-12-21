// Faithful copy of IdempotentProducerTable from technologies/redis/examples/ts/lib/streams.ts
// with one seeded bug: entries never expire from the deduplication window.
import type { Stream } from '../../../lib/streams.ts';

export class IdempotentProducerTable {
  private readonly seen = new Map<string, { entryId: string; at: number }>();
  private readonly durationMs: number;
  private readonly maxSize: number;
  constructor(durationMs: number, maxSize: number) {
    this.durationMs = durationMs;
    this.maxSize = maxSize;
  }
  add(
    stream: Stream,
    producer: string,
    msgId: string,
    fields: Record<string, string>,
  ): { id: string; duplicate: boolean } {
    const key = `${producer}\u0000${msgId}`;
    // seeded bug: durationMs expiry is never applied
    const hit = this.seen.get(key);
    if (hit) return { id: hit.entryId, duplicate: true };
    const id = stream.xadd(fields);
    this.seen.set(key, { entryId: id, at: stream.now });
    while (this.seen.size > this.maxSize) this.seen.delete(this.seen.keys().next().value!);
    return { id, duplicate: false };
  }
}
