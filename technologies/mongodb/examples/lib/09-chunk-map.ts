/** A range of keys. It starts at `from` and ends before the next chunk. */
export interface Chunk {
  readonly from: number;
  readonly shard: number;
}

/** Says which shard owns which keys. Keys start at 0. Each change gives a new map with a new version. */
export class ChunkMap {
  readonly chunks: readonly Chunk[];
  readonly version: number;

  constructor(chunks: readonly Chunk[], version = 1) {
    this.chunks = chunks;
    this.version = version;
  }

  /** The position of the last chunk that starts at or before the key. */
  indexOf(key: number): number {
    let low = 0;
    let high = this.chunks.length - 1;
    while (low < high) {
      // invariant: chunks[low].from <= key, and every chunk behind `high` starts after the key
      const middle = Math.ceil((low + high) / 2);
      if (this.chunks[middle]!.from <= key) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  shardOf(key: number): number {
    return this.chunks[this.indexOf(key)]!.shard;
  }

  /** The shards that a query for the keys from `min` to `max` must ask. */
  shardsOf(min: number, max: number): number[] {
    const chunks = this.chunks.slice(this.indexOf(min), this.indexOf(max) + 1);
    return [...new Set(chunks.map(({ shard }) => shard))];
  }

  split(at: number): ChunkMap {
    const index = this.indexOf(at);
    const { from, shard } = this.chunks[index]!;
    if (from === at) return this;
    const chunks = [
      ...this.chunks.slice(0, index + 1),
      { from: at, shard },
      ...this.chunks.slice(index + 1),
    ];
    return new ChunkMap(chunks, this.version + 1);
  }

  /** Gives the chunk that contains the key to another shard. */
  move(key: number, shard: number): ChunkMap {
    const moved = this.indexOf(key);
    const chunks = this.chunks.map((chunk, index) =>
      index === moved ? { ...chunk, shard } : chunk,
    );
    return new ChunkMap(chunks, this.version + 1);
  }
}
