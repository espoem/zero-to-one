package dsa

/** Robin Hood open-addressing hash table with backward-shift deletion. */
final class RobinHoodHashTable[K, V](initialCapacity: Int = 16) {
  private final class Entry(val key: K, var value: V, var dib: Int)

  private var table: Array[Option[Entry]] = {
    var cap = 1
    while (cap < initialCapacity) cap <<= 1
    Array.fill[Option[Entry]](cap)(None)
  }
  private var count = 0
  private val maxLoadFactor = 0.75

  def size: Int = count
  def capacity: Int = table.length

  private def hash(key: K): Int = {
    val str = String.valueOf(key)
    var h = 0x811c9dc5
    var i = 0
    while (i < str.length) {
      h ^= str.charAt(i).toInt
      h *= 16777619
      i += 1
    }
    h & (table.length - 1)
  }

  def set(key: K, value: V): Unit = {
    if (count >= table.length * maxLoadFactor) resize(table.length * 2)

    var slot = hash(key)
    var entry = new Entry(key, value, 0)
    var placed = false
    while (!placed) {
      table(slot) match {
        case None =>
          table(slot) = Some(entry)
          count += 1
          placed = true
        case Some(existing) if existing.key == key =>
          existing.value = value
          placed = true
        case Some(existing) =>
          if (entry.dib > existing.dib) {
            table(slot) = Some(entry)
            entry = existing
          }
          slot = (slot + 1) & (table.length - 1)
          entry.dib += 1
      }
    }
  }

  def get(key: K): Option[V] = {
    var slot = hash(key)
    var dib = 0
    var result: Option[V] = None
    var searching = true
    while (searching) {
      table(slot) match {
        case None =>
          searching = false
        case Some(entry) if entry.key == key =>
          result = Some(entry.value)
          searching = false
        case Some(entry) if dib > entry.dib =>
          searching = false
        case Some(_) =>
          slot = (slot + 1) & (table.length - 1)
          dib += 1
      }
    }
    result
  }

  def has(key: K): Boolean = get(key).isDefined

  def delete(key: K): Boolean = {
    var slot = hash(key)
    var dib = 0
    var deleted = false
    var searching = true
    while (searching) {
      table(slot) match {
        case None =>
          searching = false
        case Some(entry) if dib > entry.dib =>
          searching = false
        case Some(entry) if entry.key == key =>
          table(slot) = None
          count -= 1
          var currSlot = slot
          var nextSlot = (currSlot + 1) & (table.length - 1)
          var shifting = true
          while (shifting) {
            table(nextSlot) match {
              case Some(next) if next.dib > 0 =>
                next.dib -= 1
                table(currSlot) = Some(next)
                table(nextSlot) = None
                currSlot = nextSlot
                nextSlot = (nextSlot + 1) & (table.length - 1)
              case _ =>
                shifting = false
            }
          }
          deleted = true
          searching = false
        case Some(_) =>
          slot = (slot + 1) & (table.length - 1)
          dib += 1
      }
    }
    deleted
  }

  private def resize(newCapacity: Int): Unit = {
    val oldTable = table
    table = Array.fill[Option[Entry]](newCapacity)(None)
    count = 0
    oldTable.foreach {
      case Some(entry) => set(entry.key, entry.value)
      case None        => ()
    }
  }
}

/** Rabin-Karp rolling-hash substring search over UTF-16 code units. */
def rabinKarpSearch(text: String, pattern: String): Vector[Int] = {
  val matches = Vector.newBuilder[Int]
  val n = text.length
  val m = pattern.length
  if (m == 0 || n < m) return Vector.empty

  val base = 256L
  val mod = 1000000007L
  var power = 1L
  var i = 0
  while (i < m - 1) {
    power = (power * base) % mod
    i += 1
  }

  var patternHash = 0L
  var textHash = 0L
  i = 0
  while (i < m) {
    patternHash = (patternHash * base + pattern.charAt(i).toInt) % mod
    textHash = (textHash * base + text.charAt(i).toInt) % mod
    i += 1
  }

  i = 0
  while (i <= n - m) {
    if (patternHash == textHash && text.substring(i, i + m) == pattern) matches += i
    if (i < n - m) {
      val highTerm = (text.charAt(i).toInt * power) % mod
      var rolled = (textHash - highTerm) % mod
      if (rolled < 0) rolled += mod
      textHash = (rolled * base + text.charAt(i + m).toInt) % mod
    }
    i += 1
  }
  matches.result()
}
