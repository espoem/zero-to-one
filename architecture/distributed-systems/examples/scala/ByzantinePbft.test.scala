package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ByzantinePbftTest extends ScalaCheckSuite:

  test("mathematical 3f + 1 bound: 2f + 1 fails, 3f + 1 succeeds") {
    assertEquals(canTolerateByzantine(3, 1), false)
    assertEquals(canTolerateByzantine(4, 1), true)
    assertEquals(canTolerateByzantine(5, 2), false)
    assertEquals(canTolerateByzantine(7, 2), true)
  }

  test("PBFT reaches Prepared on 2f prepares and Committed on 2f + 1 commits") {
    val node = PbftNode(1, 4)
    val digest = "sha256_hash_of_transaction_payload"
    assertEquals(node.f, 1)
    assertEquals(node.N, 4)
    assertEquals(node.handlePrePrepare(0, 1, digest), true)

    assertEquals(node.handlePrepare(1, digest, digest), false)
    assertEquals(node.prepared, false)
    assertEquals(node.handlePrepare(2, digest, digest), true)
    assertEquals(node.prepared, true)

    assertEquals(node.handleCommit(0, digest, digest), false)
    assertEquals(node.handleCommit(1, digest, digest), false)
    assertEquals(node.committed, false)
    assertEquals(node.handleCommit(2, digest, digest), true)
    assertEquals(node.committed, true)
  }

  test(
    "PBFT edge cases: pre-prepare validation, bad/duplicate digests, thresholds, commit before prepared"
  ) {
    val node = PbftNode(0, 4)
    assertEquals(node.handlePrePrepare(-1, 0, "d"), false)
    assertEquals(node.handlePrePrepare(0, -1, "d"), false)
    assertEquals(node.handlePrePrepare(0, 0, ""), false)
    assertEquals(node.handlePrePrepare(0, 0, "d"), true)

    // Wrong digest is ignored and does not add a vote.
    assertEquals(node.handlePrepare(1, "wrong", "d"), false)
    assertEquals(node.handlePrepare(1, "d", "d"), false)
    // Duplicate from same node does not count twice.
    assertEquals(node.handlePrepare(1, "d", "d"), false)
    assertEquals(node.handlePrepare(2, "d", "d"), true)
    // Once prepared, a valid prepare still returns true; wrong digest still returns false.
    assertEquals(node.handlePrepare(3, "d", "d"), true)
    assertEquals(node.handlePrepare(3, "wrong", "d"), false)

    assertEquals(node.handleCommit(0, "wrong", "d"), false)
    assertEquals(node.handleCommit(0, "d", "d"), false)
    assertEquals(node.handleCommit(0, "d", "d"), false)
    assertEquals(node.handleCommit(1, "d", "d"), false)
    assertEquals(node.handleCommit(2, "d", "d"), true)
    assertEquals(node.handleCommit(3, "d", "d"), true)

    // handleCommit does not require prepared state in the baseline.
    val commitOnly = PbftNode(1, 4)
    assertEquals(commitOnly.prepared, false)
    commitOnly.handleCommit(0, "d", "d")
    commitOnly.handleCommit(1, "d", "d")
    assertEquals(commitOnly.handleCommit(2, "d", "d"), true)
    assertEquals(commitOnly.committed, true)
    assertEquals(commitOnly.prepared, false)

    // N = 7 => f = 2, prepare needs 4, commit needs 5.
    val large = PbftNode(0, 7)
    assertEquals(large.f, 2)
    for i <- 0 until 3 do assertEquals(large.handlePrepare(i, "d", "d"), false)
    assertEquals(large.handlePrepare(3, "d", "d"), true)
    for i <- 0 until 4 do assertEquals(large.handleCommit(i, "d", "d"), false)
    assertEquals(large.handleCommit(4, "d", "d"), true)

    // N = 3 => f = 0, the first valid prepare satisfies the 2f = 0 threshold.
    val small = PbftNode(0, 3)
    assertEquals(small.f, 0)
    assertEquals(small.handlePrepare(0, "d", "d"), true)
    assertEquals(small.prepared, true)
  }

  test("canTolerateByzantine edge cases") {
    assertEquals(canTolerateByzantine(1, 0), true)
    assertEquals(canTolerateByzantine(0, 0), false)
    assertEquals(canTolerateByzantine(2, 0), true)
    assertEquals(canTolerateByzantine(2, 1), false)
    assertEquals(canTolerateByzantine(4, 0), true)
    assertEquals(canTolerateByzantine(6, 2), false) // N >= 3f+1 => 7 required
  }

  property("canTolerateByzantine is equivalent to N >= 3f + 1") {
    forAll(Gen.choose(0, 50), Gen.choose(0, 20)) { (n, f) =>
      assertEquals(canTolerateByzantine(n, f), n >= 3 * f + 1, s"n=$n f=$f")
    }
  }

  property("PbftNode prepare phase matches a distinct-voter threshold oracle") {
    val genScenario =
      for
        totalNodes <- Gen.oneOf(3, 4, 7)
        len <- Gen.choose(0, 9)
        events <- Gen.listOfN(
          len,
          for
            from <- Gen.choose(0, totalNodes - 1)
            matches <- Gen.oneOf(true, false)
          yield (from, matches)
        )
      yield (totalNodes, events)
    forAll(genScenario) { case (totalNodes, events) =>
      val node = PbftNode(1, totalNodes)
      val threshold = 2 * node.f
      val votes = scala.collection.mutable.Set.empty[Int]
      var prepared = false
      for (from, matches) <- events do
        val digest = if matches then "d" else "wrong"
        val result = node.handlePrepare(from, digest, "d")
        val expected =
          if !matches then false
          else
            votes += from
            if votes.size >= threshold then prepared = true
            prepared
        assertEquals(result, expected)
        assertEquals(node.prepared, prepared)
    }
  }

  property("PbftNode commit phase matches a distinct-voter threshold oracle") {
    val genScenario =
      for
        totalNodes <- Gen.oneOf(3, 4, 7)
        len <- Gen.choose(0, 10)
        events <- Gen.listOfN(
          len,
          for
            from <- Gen.choose(0, totalNodes - 1)
            matches <- Gen.oneOf(true, false)
          yield (from, matches)
        )
      yield (totalNodes, events)
    forAll(genScenario) { case (totalNodes, events) =>
      val node = PbftNode(1, totalNodes)
      val threshold = 2 * node.f + 1
      val votes = scala.collection.mutable.Set.empty[Int]
      var committed = false
      for (from, matches) <- events do
        val digest = if matches then "d" else "wrong"
        val result = node.handleCommit(from, digest, "d")
        val expected =
          if !matches then false
          else
            votes += from
            if votes.size >= threshold then committed = true
            committed
        assertEquals(result, expected)
        assertEquals(node.committed, committed)
    }
  }
