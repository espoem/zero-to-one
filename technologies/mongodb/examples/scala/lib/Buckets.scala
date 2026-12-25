package mongotrack

/** One document with a part of a long list. */
final case class Bucket[T](key: String, count: Int, items: Vector[T])

/** Stores a long list as documents with a limited number of items each. */
final class BucketStore[T](limit: Int):
  private var buckets = Vector.empty[Bucket[T]]

  /** The documents of one list, oldest first. */
  def bucketsOf(key: String): Vector[Bucket[T]] = buckets.filter(_.key == key)

  /** One update with the filter `{ key, count: { $lt: limit } }` and
    * `upsert: true`.
    */
  def append(key: String, item: T): Unit =
    val at = buckets.indexWhere(b => b.key == key && b.count < limit)
    val old = buckets.lift(at).getOrElse(Bucket(key, 0, Vector.empty[T]))
    val next = Bucket(key, old.count + 1, old.items :+ item)
    // invariant: count is the number of items, and it is never above the limit
    buckets = if at == -1 then buckets :+ next else buckets.updated(at, next)

  /** The newest items first. Reads only as many documents as it needs. */
  def newest(key: String, amount: Int): List[T] =
    bucketsOf(key).reverseIterator
      .flatMap(_.items.reverseIterator)
      .take(amount)
      .toList
