// Seeded bug: identical to ../../../lib/09-chunk-move.ts except that a shard also returns documents that it does not own.
import { ChunkMap } from '../../../lib/09-chunk-map.ts';

interface Move {
  readonly key: number;
  readonly to: number;
}

/** A collection on several shards. A chunk can move while the router works with an old map. */
export class ShardedCollectionBug {
  /** The real map, stored by the config server. */
  private map: ChunkMap;
  /** The copy of the router. It can be old. */
  private known: ChunkMap;
  private shards: readonly (readonly number[])[];
  private moving: Move | undefined;

  constructor(shards: number, map: ChunkMap = new ChunkMap([{ from: 0, shard: 0 }])) {
    this.map = map;
    this.known = map;
    this.shards = Array.from({ length: shards }, () => []);
  }

  /** The keys that a shard has on its disk, also those that it no longer owns. */
  stored(shard: number): readonly number[] {
    return this.shards[shard]!;
  }

  insert(key: number): void {
    this.refresh();
    this.store(this.known.shardOf(key), [key]);
  }

  find(min: number, max: number): number[] {
    this.refresh();
    return this.known
      .shardsOf(min, max)
      .flatMap((shard) => this.stored(shard).filter((key) => this.map.shardOf(key) >= 0))
      .filter((key) => key >= min && key <= max)
      .toSorted((a, b) => a - b);
  }

  split(at: number): void {
    this.map = this.map.split(at);
  }

  /** Copies the documents of a chunk. The old shard still answers and takes writes. */
  startMove(key: number, to: number): void {
    if (this.moving !== undefined || this.map.shardOf(key) === to) return;
    this.moving = { key, to };
    this.copy(this.moving);
  }

  /** Copies the last changes and changes the owner. Writes wait during this short step. */
  finishMove(): void {
    if (this.moving === undefined) return;
    this.copy(this.moving);
    this.map = this.map.move(this.moving.key, this.moving.to);
    this.moving = undefined;
  }

  /** Deletes the documents that a shard has but does not own. Runs some time after the move. */
  removeOrphans(): void {
    const target = this.moving?.to;
    this.shards = this.shards.map((keys, shard) =>
      shard === target ? keys : keys.filter((key) => this.map.shardOf(key) === shard),
    );
  }

  /** A shard refuses a request that was made with an old map. The router then loads the new one. */
  private refresh(): void {
    if (this.known.version !== this.map.version) this.known = this.map;
  }

  private copy({ key, to }: Move): void {
    const chunk = this.map.indexOf(key);
    const source = this.stored(this.map.shardOf(key));
    const keys = source.filter((each) => this.map.indexOf(each) === chunk);
    this.store(to, keys);
  }

  private store(shard: number, keys: readonly number[]): void {
    this.shards = this.shards.map((old, index) =>
      index === shard ? [...new Set([...old, ...keys])] : old,
    );
  }
}
