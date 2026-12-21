package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ConcurrencyAndInterviewSuite extends ScalaCheckSuite {
  test("TreiberStack executes LIFO push and pop and reports emptiness") {
    val stack = new TreiberStack[Int]()
    assertEquals(stack.pop(), None)
    assert(stack.isEmpty)
    stack.push(10)
    stack.push(20)
    stack.push(30)
    assert(!stack.isEmpty)
    assertEquals(stack.pop(), Some(30))
    assertEquals(stack.pop(), Some(20))
    assertEquals(stack.pop(), Some(10))
    assertEquals(stack.pop(), None)
    assertEquals(stack.pop(), None)
    assert(stack.isEmpty)
  }

  property(
    "TreiberStack matches a List stack oracle over mixed push/pop traces"
  ) {
    val genOps = for {
      count <- Gen.choose(0, 80)
      ops <- Gen.listOfN(count, Gen.option(Gen.choose(-5, 5)))
    } yield ops

    forAll(genOps) { ops =>
      val stack = new TreiberStack[Int]()
      var oracle: List[Int] = Nil
      for op <- ops do {
        op match
          case Some(value) =>
            stack.push(value)
            oracle = value :: oracle
          case None =>
            val expected = oracle.headOption
            assertEquals(stack.pop(), expected)
            oracle = oracle.drop(1)
        assertEquals(stack.isEmpty, oracle.isEmpty)
      }
      while oracle.nonEmpty do {
        assertEquals(stack.pop(), oracle.headOption)
        oracle = oracle.tail
      }
      assertEquals(stack.pop(), None)
      assert(stack.isEmpty)
      true
    }
  }

  test("hasWaitCycle detects cycles, self-loops and acyclic wait graphs") {
    assertEquals(hasWaitCycle(Vector(("T1", "T2"), ("T2", "T1"))), true)
    assertEquals(hasWaitCycle(Vector(("T1", "T2"), ("T2", "T3"))), false)
    assertEquals(
      hasWaitCycle(Vector(("T1", "T2"), ("T2", "T3"), ("T3", "T1"))),
      true
    )
    assertEquals(hasWaitCycle(Vector(("T1", "T1"))), true)
    assertEquals(hasWaitCycle(Vector.empty), false)
    assertEquals(
      hasWaitCycle(Vector(("T4", "T4"), ("T1", "T2"), ("T2", "T3"))),
      true
    )
    assertEquals(
      hasWaitCycle(
        Vector(("T1", "T2"), ("T3", "T4"), ("T2", "T3"), ("T4", "T0"))
      ),
      false
    )
  }

  property("hasWaitCycle matches a Floyd-Warshall reachability cycle oracle") {
    val genEdges = for {
      count <- Gen.choose(0, 12)
      raw <- Gen.listOfN(
        count,
        for {
          from <- Gen.choose(0, 4)
          to <- Gen.choose(0, 4)
        } yield (from, to)
      )
    } yield raw

    forAll(genEdges) { raw =>
      val edges = raw.map { case (from, to) => (s"T$from", s"T$to") }
      val reach = Array.fill[Boolean](5, 5)(false)
      for (from, to) <- raw do reach(from)(to) = true
      var k = 0
      while k < 5 do {
        var i = 0
        while i < 5 do {
          var j = 0
          while j < 5 do {
            if reach(i)(k) && reach(k)(j) then reach(i)(j) = true
            j += 1
          }
          i += 1
        }
        k += 1
      }
      val expected = (0 until 5).exists(i => reach(i)(i))
      assertEquals(hasWaitCycle(edges), expected)
      true
    }
  }
}
