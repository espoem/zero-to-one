package mongotrack

/** A range of keys. It starts at `from` and ends before the next chunk. */
final case class Chunk(from: Int, shard: Int)

/** Says which shard owns which keys. Keys start at 0. Each change gives a new
  * map with a new version.
  */
final case class ChunkMap(chunks: Vector[Chunk], version: Int = 1):
  /** The position of the last chunk that starts at or before the key. */
  def indexOf(key: Int): Int = chunks.lastIndexWhere(_.from <= key)

  def shardOf(key: Int): Int = chunks(indexOf(key)).shard

  /** The shards that a query for the keys from `min` to `max` must ask. */
  def shardsOf(min: Int, max: Int): Vector[Int] =
    chunks.slice(indexOf(min), indexOf(max) + 1).map(_.shard).distinct

  def split(at: Int): ChunkMap =
    val index = indexOf(at)
    if chunks(index).from == at then this
    else
      val added = Chunk(at, chunks(index).shard)
      ChunkMap(chunks.patch(index + 1, List(added), 0), version + 1)

  /** Gives the chunk that contains the key to another shard. */
  def move(key: Int, shard: Int): ChunkMap =
    val index = indexOf(key)
    ChunkMap(
      chunks.updated(index, chunks(index).copy(shard = shard)),
      version + 1
    )
