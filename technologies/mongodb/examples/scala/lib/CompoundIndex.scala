package mongotrack

/** One field of an index. The direction is 1 or -1. */
final case class IndexField(path: String, direction: Int = 1)

/** An inclusive range of values. A missing end means that the range is open
  * there.
  */
final case class Range(low: Option[Value] = None, high: Option[Value] = None)

final case class ScanResult(ids: Vector[Int], examined: Int)

/** Finds the keys of a document. */
object IndexKeys:
  import Value.*

  /** The value under a path, and the first array on the way to it. */
  private def look(document: Value, path: String): (Value, Option[String]) =
    val parts = path.split('.').toList
    def go(at: Value, depth: Int): (Value, Option[String]) = at match
      case Arr(_) => (at, Some(parts.take(depth).mkString(".")))
      case _ if depth == parts.size => (at, None)
      case Doc(fields)              =>
        go(
          fields
            .collectFirst { case (n, v) if n == parts(depth) => v }
            .getOrElse(Null),
          depth + 1
        )
      case _ => (Null, None)
    go(document, 0)

  /** An array gives one key for each item. Arrays in arrays are not covered. */
  def keysOf(document: Doc, fields: Seq[IndexField]): List[List[Value]] =
    val found = fields.toList.map(field => look(document, field.path))
    found.flatMap(_(1)).distinct match
      case Nil         => List(found.map(_(0)))
      case path :: Nil =>
        look(document, path)(0) match
          case Arr(items) if items.nonEmpty =>
            // invariant: one item stands in for the array, so all fields of a key come from it
            items
              .flatMap(item =>
                keysOf(
                  DocumentUpdate
                    .applyUpdate(document, Change.Set(path, item)),
                  fields
                )
              )
              .distinct
          case _ =>
            keysOf(
              DocumentUpdate.applyUpdate(document, Change.Unset(path)),
              fields
            )
      case paths =>
        throw IllegalArgumentException(
          s"cannot index parallel arrays: ${paths.mkString(", ")}"
        )

/** A sorted list of keys. The server uses a B-tree for the same order. */
final class CompoundIndex(fields: Vector[IndexField], unique: Boolean = false):
  private type Key = List[Value]
  private var entries = Vector.empty[(Key, Int)]

  def size: Int = entries.size

  /** Adds or replaces the entries of a document. */
  def put(id: Int, document: Value.Doc): Unit =
    val others = entries.filter(_(1) != id)
    val added = IndexKeys.keysOf(document, fields).map((_, id))
    if unique && added.exists(a =>
        others.exists(o => compareKeys(a(0), o(0)) == 0)
      )
    then throw IllegalArgumentException("duplicate key")
    entries = (others ++ added).sortWith { (a, b) =>
      val order = compareKeys(a(0), b(0))
      order < 0 || (order == 0 && a(1) < b(1))
    }

  def remove(id: Int): Unit = entries = entries.filter(_(1) != id)

  /** Reads the keys inside all ranges, and jumps over keys that cannot match.
    */
  def scan(ranges: Range*): ScanResult =
    @annotation.tailrec
    def go(at: Int, ids: Vector[Int], examined: Int): ScanResult =
      if at >= entries.size then ScanResult(ids.distinct, examined)
      else
        // invariant: ids contains every match before `at`, in the order of the index
        val (key, id) = entries(at)
        val sides = key.indices.map(f => side(f, key(f), ranges(f)))
        sides.indexWhere(_ != 0) match
          case -1                => go(at + 1, ids :+ id, examined + 1)
          case f if sides(f) < 0 =>
            go(seek(key.take(f), ranges, at + 1), ids, examined + 1)
          case f =>
            // Go on with the next value of an earlier field that has not reached its end.
            val length = (f to 1 by -1)
              .find(n => !isAtEnd(n - 1, key, ranges))
              .getOrElse(0)
            if length == 0 then ScanResult(ids.distinct, examined + 1)
            else
              val prefix = key.take(length)
              go(
                next(at, k => compareKeys(k.take(length), prefix) > 0),
                ids,
                examined + 1
              )
    go(seek(Nil, ranges, 0), Vector.empty, 0)

  /** -1 before the range, 0 inside, 1 after it, in the direction of the field.
    */
  private def side(field: Int, value: Value, range: Range): Int =
    val direction = fields(field).direction
    if range.low.exists(ValueOrder.compare(value, _) < 0) then -direction
    else if range.high.exists(ValueOrder.compare(value, _) > 0) then direction
    else 0

  private def isAtStart(field: Int, key: Key, ranges: Seq[Range]): Boolean =
    val bound = if fields(field).direction == 1 then ranges(field).low
    else ranges(field).high
    bound.exists(ValueOrder.compare(key(field), _) == 0)

  private def isAtEnd(field: Int, key: Key, ranges: Seq[Range]): Boolean =
    val bound = if fields(field).direction == 1 then ranges(field).high
    else ranges(field).low
    bound.exists(ValueOrder.compare(key(field), _) == 0)

  /** The first entry that has reached the start of the ranges under a prefix.
    */
  private def seek(prefix: Key, ranges: Seq[Range], from: Int): Int =
    next(
      from,
      key =>
        val order = compareKeys(key.take(prefix.size), prefix)
        if order != 0 then order > 0
        else
          (prefix.size until fields.size)
            .find(f =>
              side(f, key(f), ranges(f)) < 0 || !isAtStart(f, key, ranges)
            )
            .forall(f => side(f, key(f), ranges(f)) >= 0)
    )

  /** Binary search for the first entry from `from` on that fulfils a condition.
    */
  private def next(from: Int, fulfils: Key => Boolean): Int =
    @annotation.tailrec
    def go(low: Int, high: Int): Int =
      if low >= high then low
      else
        val middle = (low + high) / 2
        if fulfils(entries(middle)(0)) then go(low, middle)
        else go(middle + 1, high)
    go(from, entries.size)

  private def compareKeys(a: Key, b: Key): Int =
    fields.iterator
      .zip(a.iterator.zip(b))
      .map((field, pair) =>
        ValueOrder.compare(pair(0), pair(1)) * field.direction
      )
      .find(_ != 0)
      .getOrElse(0)
