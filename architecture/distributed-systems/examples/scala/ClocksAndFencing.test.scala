package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ClocksAndFencingTest extends ScalaCheckSuite:

  def naiveCompare(v1: Seq[Int], v2: Seq[Int]): CausalRelation =
    val less = v1.indices.exists(i => v1(i) < v2(i))
    val greater = v1.indices.exists(i => v1(i) > v2(i))
    if !less && !greater then CausalRelation.EQUAL
    else if less && !greater then CausalRelation.LESS
    else if greater && !less then CausalRelation.GREATER
    else CausalRelation.CONCURRENT

  test("LamportClock preserves unidirectional causality and updates to max+1") {
    val c1 = LamportClock()
    val c2 = LamportClock()
    val t1 = c1.tick()
    val t2 = c2.update(t1)
    assert(t1 < t2)
    assertEquals(c1.getTime(), 1)
    assertEquals(c2.getTime(), 2)
    // Updating with an older timestamp still advances past the local clock.
    assertEquals(c2.update(1), 3)
    assertEquals(c2.tick(), 4)
  }

  test(
    "VectorClock distinguishes causality from concurrency and handles short vectors"
  ) {
    val p0 = VectorClock(0, 3)
    val p1 = VectorClock(1, 3)
    val p2 = VectorClock(2, 3)

    p0.tick()
    p1.update(p0.vector.toIndexedSeq)
    p2.tick()

    assertEquals(p0.vector.toSeq, Seq(1, 0, 0))
    assertEquals(p1.vector.toSeq, Seq(1, 1, 0))
    assertEquals(p2.vector.toSeq, Seq(0, 0, 1))

    assertEquals(
      VectorClock.compare(p0.vector.toIndexedSeq, p1.vector.toIndexedSeq),
      CausalRelation.LESS
    )
    assertEquals(
      VectorClock.compare(p1.vector.toIndexedSeq, p0.vector.toIndexedSeq),
      CausalRelation.GREATER
    )
    assertEquals(
      VectorClock.compare(p1.vector.toIndexedSeq, p2.vector.toIndexedSeq),
      CausalRelation.CONCURRENT
    )
    assertEquals(
      VectorClock.compare(p0.vector.toIndexedSeq, p2.vector.toIndexedSeq),
      CausalRelation.CONCURRENT
    )
    assertEquals(
      VectorClock.compare(p1.vector.toIndexedSeq, p1.vector.toIndexedSeq),
      CausalRelation.EQUAL
    )

    // Missing coordinates in received vectors count as 0; short v2 coordinates compare as 0.
    val truncated = VectorClock(1, 3)
    truncated.update(IndexedSeq(4))
    assertEquals(truncated.vector.toSeq, Seq(4, 1, 0))
    assertEquals(
      VectorClock.compare(IndexedSeq(1, 0), IndexedSeq(1, 0, 5)),
      CausalRelation.EQUAL
    )
    assertEquals(
      VectorClock.compare(IndexedSeq(), IndexedSeq(1)),
      CausalRelation.EQUAL
    )
  }

  property(
    "VectorClock.compare matches the causal oracle and is antisymmetric"
  ) {
    val genVec = Gen.listOfN(3, Gen.choose(0, 4)).map(_.toVector)
    forAll(genVec, genVec) { (v1, v2) =>
      val expected = naiveCompare(v1, v2)
      assertEquals(VectorClock.compare(v1, v2), expected)
      assertEquals(VectorClock.compare(v1, v1), CausalRelation.EQUAL)
      val reverse = VectorClock.compare(v2, v1)
      val expectedReverse = expected match
        case CausalRelation.LESS       => CausalRelation.GREATER
        case CausalRelation.GREATER    => CausalRelation.LESS
        case CausalRelation.EQUAL      => CausalRelation.EQUAL
        case CausalRelation.CONCURRENT => CausalRelation.CONCURRENT
      assertEquals(reverse, expectedReverse)
    }
  }

  property(
    "VectorClock: receiving a clock advances causally (LESS) and dominates componentwise"
  ) {
    val genScenario =
      for
        a <- Gen.choose(0, 2)
        bOffset <- Gen.choose(1, 2)
        ticks <- Gen.choose(0, 6)
      yield (a, (a + bOffset) % 3, ticks)
    forAll(genScenario) { case (a, b, ticks) =>
      val c = VectorClock(a, 3)
      for _ <- 0 until ticks do c.tick()
      val other = VectorClock(b, 3)
      other.update(c.vector.toIndexedSeq)
      assertEquals(
        VectorClock.compare(c.vector.toIndexedSeq, other.vector.toIndexedSeq),
        CausalRelation.LESS
      )
      assert(c.vector.indices.forall(i => other.vector(i) >= c.vector(i)))
      assertEquals(other.vector(b), 1)
    }
  }

  test("FencedStorage rejects stale writes from a paused former lock holder") {
    val storage = FencedStorage()
    assertEquals(storage.read(), None)
    val res2 = storage.write(34, "Client 2 Write")
    assertEquals(res2.success, true)
    assertEquals(res2.error, None)
    assertEquals(storage.read(), Some("Client 2 Write"))

    val res1 = storage.write(33, "Client 1 Stale Overwrite")
    assertEquals(res1.success, false)
    assert(res1.error.exists(_.contains("expired")))
    assertEquals(storage.read(), Some("Client 2 Write"))
  }

  test(
    "FencedStorage: edge cases (negative token, equal token overwrite, monotonic tokens)"
  ) {
    val storage = FencedStorage()
    // initial highest token is 0, so negative tokens are expired and 0 is accepted
    val negative = storage.write(-1, "bad")
    assertEquals(negative.success, false)
    assert(negative.error.exists(_.contains("highest token seen is 0")))
    assertEquals(storage.read(), None)

    assertEquals(storage.write(0, "zero").success, true)
    assertEquals(storage.write(0, "zero-again").success, true)
    assertEquals(storage.read(), Some("zero-again"))
    assertEquals(storage.write(10, "ten").success, true)
    assertEquals(storage.write(9, "nine").success, false)
    assertEquals(storage.write(10, "ten-equal").success, true)
    assertEquals(storage.read(), Some("ten-equal"))
  }

  property(
    "FencedStorage: accepts iff token >= highest seen, and failures never mutate data"
  ) {
    val genOp = for
      token <- Gen.choose(-2, 10)
      value <- Gen.oneOf("a", "b", "c")
    yield (token, value)
    forAll(Gen.listOf(genOp)) { ops =>
      val storage = FencedStorage()
      var highest = 0
      var data: Option[String] = None
      for (token, value) <- ops do
        val res = storage.write(token, value)
        if token < highest then
          assertEquals(res.success, false)
          assert(res.error.exists(_.contains(s"token $token expired")))
        else
          assertEquals(res.success, true)
          assertEquals(res.error, None)
          highest = token
          data = Some(value)
        assertEquals(storage.read(), data)
    }
  }
