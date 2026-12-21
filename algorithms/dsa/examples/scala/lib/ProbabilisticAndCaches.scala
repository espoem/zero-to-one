package dsa

// 32-bit FNV-1a constants (signed Int bit patterns of the unsigned 32-bit values).
private val FnvOffsetBasis: Int = -2128831035 // 0x811c9dc5
private val FnvPrime: Int = 16777619 // 0x01000193
private val FnvSecondSeed: Int = -1640531527 // 0x9e3779b9

/** 32-bit FNV-1a Hash helper, returning the unsigned value in [0, 2^32 - 1].
  */
def fnv1a(str: String, seed: Int = FnvOffsetBasis): Long =
  var hash = seed
  var i = 0
  while i < str.length do
    hash ^= str.charAt(i).toInt
    hash = hash * FnvPrime
    i += 1
  hash.toLong & 0xffffffffL

/** Space-efficient Bloom Filter using Kirsch-Mitzenmacher 2-hash optimization.
  */
final class BloomFilter(val m: Int, val k: Int):
  require(m > 0, "sizeBits must be positive")
  require(k >= 0, "numHashes must be non-negative")
  private val bitArray = new Array[Byte]((m + 7) / 8)

  private def bitIndex(h1: Long, h2: Long, i: Int): Int =
    val mixed = (h1.toInt + i * h2.toInt).toLong & 0xffffffffL
    (mixed % m.toLong).toInt

  def add(item: String): Unit =
    val h1 = fnv1a(item, FnvOffsetBasis)
    val h2 = fnv1a(item, FnvSecondSeed)
    var i = 0
    while i < k do
      val bitIdx = bitIndex(h1, h2, i)
      val byteIdx = bitIdx / 8
      val bitOffset = bitIdx % 8
      bitArray(byteIdx) = (bitArray(byteIdx).toInt | (1 << bitOffset)).toByte
      i += 1

  def has(item: String): Boolean =
    val h1 = fnv1a(item, FnvOffsetBasis)
    val h2 = fnv1a(item, FnvSecondSeed)
    var i = 0
    while i < k do
      val bitIdx = bitIndex(h1, h2, i)
      val byteIdx = bitIdx / 8
      val bitOffset = bitIdx % 8
      if (bitArray(byteIdx).toInt & (1 << bitOffset)) == 0 then return false
      i += 1
    true

private final class LruNode[K, V](
    var key: K,
    var value: V,
    var prev: LruNode[K, V],
    var next: LruNode[K, V]
)

/** LRU Cache with O(1) get and put using Map + Doubly Linked List sentinels.
  */
final class LRUCache[K, V](capacity: Int):
  require(capacity > 0, "capacity must be positive")
  private val map = scala.collection.mutable.HashMap.empty[K, LruNode[K, V]]
  private val head =
    new LruNode[K, V](null.asInstanceOf[K], null.asInstanceOf[V], null, null)
  private val tail =
    new LruNode[K, V](null.asInstanceOf[K], null.asInstanceOf[V], null, null)
  head.next = tail
  tail.prev = head

  private def removeNode(node: LruNode[K, V]): Unit =
    node.prev.next = node.next
    node.next.prev = node.prev

  private def insertAtHead(node: LruNode[K, V]): Unit =
    node.next = head.next
    node.prev = head
    head.next.prev = node
    head.next = node

  def get(key: K): Option[V] =
    map.get(key) match
      case Some(node) =>
        removeNode(node)
        insertAtHead(node)
        Some(node.value)
      case None => None

  def put(key: K, value: V): Unit =
    map.get(key) match
      case Some(existing) =>
        existing.value = value
        removeNode(existing)
        insertAtHead(existing)
      case None =>
        if map.size >= capacity then
          // Evict tail.prev (least recently used).
          val lru = tail.prev
          removeNode(lru)
          map.remove(lru.key)
        val node = new LruNode[K, V](key, value, null, null)
        insertAtHead(node)
        map.put(key, node)

  def size: Int = map.size

/** Reservoir Sampling: Choose k elements uniformly at random from stream.
  */
def reservoirSample[T](
    stream: IndexedSeq[T],
    k: Int,
    randomFn: () => Double = () => math.random()
): Vector[T] =
  require(k >= 0, "k must be non-negative")
  if stream.length <= k then stream.toVector
  else
    val reservoir = scala.collection.mutable.ArrayBuffer.from(stream.take(k))
    var i = k
    while i < stream.length do
      val j = math.floor(randomFn() * (i + 1).toDouble).toInt
      if j < k then reservoir(j) = stream(i)
      i += 1
    reservoir.toVector
