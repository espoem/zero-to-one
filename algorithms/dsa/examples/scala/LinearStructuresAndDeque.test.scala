package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable.ArrayBuffer

class LinearStructuresAndDequeSuite extends ScalaCheckSuite:
  test("circular deque executes double-ended operations and grows on wrap") {
    val deque = new CircularDeque[Int](4)
    deque.pushBack(10)
    deque.pushBack(20)
    deque.pushFront(5)
    deque.pushFront(1)
    assertEquals(deque.length, 4)
    assertEquals(deque.peekFront(), Some(1))
    assertEquals(deque.peekBack(), Some(20))
    deque.pushBack(30)
    assert(deque.capacity >= 8)
    assertEquals(deque.popFront(), Some(1))
    assertEquals(deque.popFront(), Some(5))
    assertEquals(deque.popBack(), Some(30))
    assertEquals(deque.popBack(), Some(20))
    assertEquals(deque.popFront(), Some(10))
    assertEquals(deque.popFront(), None)
    assertEquals(deque.length, 0)
  }

  test("sentinel linked list handles head and tail edge cases") {
    val list = new SentinelLinkedList[String]()
    list.pushBack("Alpha")
    list.pushBack("Beta")
    list.pushBack("Gamma")
    assertEquals(list.length, 3)
    assertEquals(list.toArray(), Vector("Alpha", "Beta", "Gamma"))
    assertEquals(list.popFront(), Some("Alpha"))
    assertEquals(list.popFront(), Some("Beta"))
    assertEquals(list.popFront(), Some("Gamma"))
    assertEquals(list.popFront(), None)
    assertEquals(list.length, 0)
  }

  test("bitwise primitives match the Word-RAM contracts") {
    assertEquals(countSetBitsKernighan(0), 0)
    assertEquals(countSetBitsKernighan(1), 1)
    assertEquals(countSetBitsKernighan(7), 3)
    assertEquals(countSetBitsKernighan(0b10101010), 4)
    assertEquals(countSetBitsKernighan(-1), 32)
    assertEquals(lowestSetBit(12), 4)
    assertEquals(lowestSetBit(16), 16)
    assertEquals(lowestSetBit(7), 1)
    assertEquals(isPowerOfTwo(1), true)
    assertEquals(isPowerOfTwo(2), true)
    assertEquals(isPowerOfTwo(1024), true)
    assertEquals(isPowerOfTwo(1023), false)
    assertEquals(isPowerOfTwo(0), false)
    assertEquals(isPowerOfTwo(-8), false)
  }

  property("circular deque behaves like a naive mutable array model") {
    val opGen = Gen.oneOf("pushFront", "pushBack", "popFront", "popBack")
    forAll(Gen.listOf(opGen.map(op => (op, 7)))) { operations =>
      val deque = new CircularDeque[Int]()
      val model = ArrayBuffer.empty[Int]
      operations.foreach { case (op, value) =>
        op match
          case "pushFront" =>
            deque.pushFront(value)
            model.prepend(value)
          case "pushBack" =>
            deque.pushBack(value)
            model.append(value)
          case "popFront" =>
            val expected = if model.nonEmpty then Some(model.remove(0)) else None
            assertEquals(deque.popFront(), expected)
          case _ =>
            val expected = if model.nonEmpty then Some(model.remove(model.length - 1)) else None
            assertEquals(deque.popBack(), expected)
        assertEquals(deque.length, model.length)
      }
    }
  }
