package dsa

/** Double-ended queue backed by a power-of-two circular buffer. */
final class CircularDeque[T](initialCapacity: Int = 8):
  private var buffer: Array[Option[T]] =
    var cap = 1
    while cap < initialCapacity do cap <<= 1
    Array.fill[Option[T]](cap)(None)
  private var head = 0
  private var tail = 0
  private var count = 0

  def length: Int = count
  def capacity: Int = buffer.length

  def pushBack(item: T): Unit =
    if count == buffer.length then resize(buffer.length * 2)
    buffer(tail) = Some(item)
    tail = (tail + 1) & (buffer.length - 1)
    count += 1

  def pushFront(item: T): Unit =
    if count == buffer.length then resize(buffer.length * 2)
    head = (head - 1 + buffer.length) & (buffer.length - 1)
    buffer(head) = Some(item)
    count += 1

  def popFront(): Option[T] =
    if count == 0 then None
    else
      val item = buffer(head)
      buffer(head) = None
      head = (head + 1) & (buffer.length - 1)
      count -= 1
      item

  def popBack(): Option[T] =
    if count == 0 then None
    else
      tail = (tail - 1 + buffer.length) & (buffer.length - 1)
      val item = buffer(tail)
      buffer(tail) = None
      count -= 1
      item

  def peekFront(): Option[T] =
    if count == 0 then None else buffer(head)

  def peekBack(): Option[T] =
    if count == 0 then None
    else
      val index = (tail - 1 + buffer.length) & (buffer.length - 1)
      buffer(index)

  private def resize(newCapacity: Int): Unit =
    val newBuffer = Array.fill[Option[T]](newCapacity)(None)
    val oldMask = buffer.length - 1
    var i = 0
    while i < count do
      newBuffer(i) = buffer((head + i) & oldMask)
      i += 1
    buffer = newBuffer
    head = 0
    tail = count

/** Doubly linked list node; a sentinel node participates in the circular links. */
final class ListNode[T](var value: Option[T]):
  var prev: ListNode[T] = this
  var next: ListNode[T] = this

/** Queue/list with a sentinel node eliminating head/tail edge cases. */
final class SentinelLinkedList[T]:
  private val sentinel = new ListNode[T](None)
  private var count = 0

  def length: Int = count

  def pushBack(value: T): Unit =
    val node = new ListNode[T](Some(value))
    node.prev = sentinel.prev
    node.next = sentinel
    sentinel.prev.next = node
    sentinel.prev = node
    count += 1

  def popFront(): Option[T] =
    if count == 0 then None
    else
      val first = sentinel.next
      sentinel.next = first.next
      first.next.prev = sentinel
      count -= 1
      first.value

  def toArray(): Vector[T] =
    val out = Vector.newBuilder[T]
    var current = sentinel.next
    while current ne sentinel do
      current.value.foreach(out += _)
      current = current.next
    out.result()

/** Count set bits with Kernighan's x & (x - 1) loop on a 32-bit word. */
def countSetBitsKernighan(n: Int): Int =
  var x = n
  var count = 0
  while x != 0 do
    x = x & (x - 1)
    count += 1
  count

def lowestSetBit(n: Int): Int = n & -n

def isPowerOfTwo(n: Int): Boolean = n > 0 && (n & (n - 1)) == 0
