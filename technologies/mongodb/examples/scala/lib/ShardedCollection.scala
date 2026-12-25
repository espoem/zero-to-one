package mongotrack

/** A collection on several shards. A chunk can move while the router works with
  * an old map.
  */
final class ShardedCollection(shards: Int):
  private final case class Move(key: Int, to: Int)

  private var map = ChunkMap(Vector(Chunk(0, 0)))
  private var known = map
  private var keys = Vector.fill(shards)(Set.empty[Int])
  private var moving = Option.empty[Move]

  /** The keys that a shard has on its disk, also those that it no longer owns.
    */
  def stored(shard: Int): Set[Int] = keys(shard)

  def insert(key: Int): Unit =
    refresh()
    store(known.shardOf(key), Set(key))

  def find(min: Int, max: Int): Vector[Int] =
    refresh()
    known
      .shardsOf(min, max)
      .flatMap(shard => stored(shard).filter(map.shardOf(_) == shard))
      .filter(key => key >= min && key <= max)
      .sorted

  def split(at: Int): Unit = map = map.split(at)

  /** Copies the documents of a chunk. The old shard still answers and takes
    * writes.
    */
  def startMove(key: Int, to: Int): Unit =
    if moving.isEmpty && map.shardOf(key) != to then
      val move = Move(key, to)
      moving = Some(move)
      copy(move)

  /** Copies the last changes and changes the owner. Writes wait during this
    * short step.
    */
  def finishMove(): Unit =
    moving.foreach { move =>
      copy(move)
      map = map.move(move.key, move.to)
    }
    moving = None

  /** Deletes the documents that a shard has but does not own. Runs some time
    * after the move.
    */
  def removeOrphans(): Unit =
    val target = moving.map(_.to)
    keys = keys.zipWithIndex.map((own, shard) =>
      if target.contains(shard) then own
      else own.filter(map.shardOf(_) == shard)
    )

  /** A shard refuses a request that was made with an old map. The router then
    * loads the new one.
    */
  private def refresh(): Unit = if known.version != map.version then known = map

  private def copy(move: Move): Unit =
    val chunk = map.indexOf(move.key)
    store(
      move.to,
      stored(map.shardOf(move.key)).filter(map.indexOf(_) == chunk)
    )

  private def store(shard: Int, added: Set[Int]): Unit =
    keys = keys.updated(shard, keys(shard) ++ added)
