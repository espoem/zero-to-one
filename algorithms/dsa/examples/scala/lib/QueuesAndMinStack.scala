package dsa

import scala.collection.mutable.ArrayBuffer

/** FIFO queue with a head index and amortized O(1) compaction. */
final class HeadIndexQueue[T] {
  private var items: ArrayBuffer[Option[T]] = ArrayBuffer.empty
  private var head: Int = 0
  private var movedCount: Int = 0

  def moved: Int = movedCount
  def length: Int = items.length - head

  def enqueue(x: T): Unit = items += Some(x)

  def dequeue(): Option[T] = {
    if (head == items.length) None
    else {
      val x = items(head)
      items(head) = None
      head += 1
      if (head >= 32 && head * 2 >= items.length) {
        movedCount += items.length - head
        items = items.drop(head)
        head = 0
      }
      x
    }
  }
}
