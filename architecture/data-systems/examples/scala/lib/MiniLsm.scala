package datasys

import scala.collection.mutable

/** Double-hashing Bloom filter over UTF-16 code units, matching the TypeScript baseline hashes. */
final class SimpleBloomFilter(val size: Int = 256):
  if size <= 0 then throw new IllegalArgumentException("Bloom filter size must be positive")

  val bits: Array[Byte] = new Array[Byte]((size + 7) / 8)

  private def hash1(str: String): Int =
    var h = 0x811c9dc5L.toInt
    var i = 0
    while i < str.length do
      h = h ^ str.charAt(i).toInt
      h = h * 0x01000193
      i += 1
    (math.abs(h.toLong) % size).toInt

  private def hash2(str: String): Int =
    var h = 5381
    var i = 0
    while i < str.length do
      h = (h << 5) + h + str.charAt(i).toInt
      i += 1
    (math.abs(h.toLong) % size).toInt

  def add(key: String): Unit =
    val h1 = hash1(key)
    val h2 = hash2(key)
    val i1 = h1 >> 3
    val i2 = h2 >> 3
    bits(i1) = (bits(i1).toInt | (1 << (h1 & 7))).toByte
    bits(i2) = (bits(i2).toInt | (1 << (h2 & 7))).toByte

  def mightContain(key: String): Boolean =
    val h1 = hash1(key)
    val h2 = hash2(key)
    val bit1 = (bits(h1 >> 3).toInt & (1 << (h1 & 7))) != 0
    val bit2 = (bits(h2 >> 3).toInt & (1 << (h2 & 7))) != 0
    bit1 && bit2

/** One sorted SSTable entry; None represents a deletion tombstone. */
final case class SstableEntry(key: String, value: Option[String])

final case class Sstable(entries: Vector[SstableEntry], filter: SimpleBloomFilter)

/** In-memory LSM engine with a mutable memtable, newest-first SSTables, Bloom filters, and major
  * compaction.
  */
final class MiniLSM(val memtableThreshold: Int = 5):
  val memtable: mutable.LinkedHashMap[String, Option[String]] = mutable.LinkedHashMap.empty
  var sstables: List[Sstable] = Nil

  def put(key: String, value: String): Unit =
    memtable(key) = Some(value)
    checkFlush()

  def delete(key: String): Unit =
    memtable(key) = None
    checkFlush()

  private def checkFlush(): Unit =
    if memtable.size >= memtableThreshold then flush()

  def flush(): Unit =
    if memtable.nonEmpty then
      val sortedEntries = memtable.iterator
        .map { case (key, value) => SstableEntry(key, value) }
        .toVector
        .sortBy(_.key)
      val filter = new SimpleBloomFilter()
      sortedEntries.foreach(entry => filter.add(entry.key))
      sstables = Sstable(sortedEntries, filter) :: sstables
      memtable.clear()

  def get(key: String): Option[String] =
    memtable.get(key) match
      case Some(value) => value
      case None =>
        var result: Option[String] = None
        var found = false
        val iterator = sstables.iterator
        while iterator.hasNext && !found do
          val sstable = iterator.next()
          if sstable.filter.mightContain(key) then
            var left = 0
            var right = sstable.entries.length - 1
            while left <= right && !found do
              val mid = (left + right) >>> 1
              val entry = sstable.entries(mid)
              val cmp = key.compareTo(entry.key)
              if cmp == 0 then
                result = entry.value
                found = true
              else if cmp < 0 then right = mid - 1
              else left = mid + 1
        result

  def compact(): Unit =
    if sstables.length >= 2 then
      val merged = mutable.LinkedHashMap.empty[String, Option[String]]
      var i = sstables.length - 1
      while i >= 0 do
        sstables(i).entries.foreach(entry => merged(entry.key) = entry.value)
        i -= 1

      val compactedEntries = merged.iterator
        .collect { case (key, Some(value)) => SstableEntry(key, Some(value)) }
        .toVector
        .sortBy(_.key)
      val filter = new SimpleBloomFilter()
      compactedEntries.foreach(entry => filter.add(entry.key))
      sstables = List(Sstable(compactedEntries, filter))
