package nesttrack

enum CacheAnswer:
  case Hit, Wait, Load

/** One key of a cache. The version grows with each invalidation, and a value
  * that was read before does not go into the cache.
  */
final case class Slot(
    value: Option[Int] = None,
    loading: Boolean = false,
    version: Int = 1
):
  /** `Load` means: you read the database. Keep the version for `store`. */
  def look: (Slot, CacheAnswer) =
    if value.isDefined then (this, CacheAnswer.Hit)
    else if loading then (this, CacheAnswer.Wait)
    else (copy(loading = true), CacheAnswer.Load)

  /** The end of a load. After an error, there is no value, and somebody else
    * may try.
    */
  def store(read: Int, loaded: Option[Int]): Slot =
    if read != version then this else copy(value = loaded, loading = false)

  /** Call it after each change of the database. */
  def invalidate: Slot = Slot(version = version + 1)
