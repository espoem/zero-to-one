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
    assertEquals(node.f, 1)
    assertEquals(node.N, 4)
    assertEquals(node.handlePrePrepare(0, 1, "d"), true)

    assertEquals(node.handlePrepare(1, "d"), false)
    assertEquals(node.handlePrepare(1, "d"), false) // a duplicate does not count twice
    assertEquals(node.handlePrepare(3, "wrong"), false)
    assertEquals(node.handlePrepare(2, "d"), true)

    assertEquals(node.handleCommit(0, "d"), false)
    assertEquals(node.handleCommit(1, "d"), false)
    assertEquals(node.handleCommit(3, "wrong"), false)
    assertEquals(node.handleCommit(2, "d"), true)
  }

  test("a prepare of the primary is not one of the 2f prepares") {
    val node = PbftNode(1, 4)
    node.handlePrePrepare(0, 1, "d")
    assertEquals(node.handlePrepare(0, "d"), false)
    assertEquals(node.handlePrepare(1, "d"), false)
    assertEquals(node.handlePrepare(3, "d"), true)
  }

  test("a node refuses a second digest and commits only when it is prepared") {
    val node = PbftNode(1, 4)
    for from <- Seq(0, 2, 3) do assertEquals(node.handleCommit(from, "d"), false)
    assertEquals(node.handlePrePrepare(0, 1, "d"), true)
    assertEquals(node.handlePrePrepare(0, 1, "other"), false)
    assertEquals(node.committed, false)
    node.handlePrepare(2, "d")
    node.handlePrepare(3, "d")
    assertEquals(node.committed, true) // the earlier commits count now
  }

  test("PBFT edge cases: pre-prepare validation and a cluster without faults") {
    val single = PbftNode(0, 1)
    assertEquals(single.handlePrePrepare(-1, 0, "d"), false)
    assertEquals(single.handlePrePrepare(0, -1, "d"), false)
    assertEquals(single.handlePrePrepare(0, 0, ""), false)
    assertEquals(single.prepared, false)
    assertEquals(single.handlePrePrepare(0, 0, "d"), true)
    assertEquals(single.prepared, true)
    assertEquals(single.handleCommit(0, "d"), true)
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

  property("PbftNode certificates match an oracle over the whole history") {
    val genScenario =
      for
        totalNodes <- Gen.oneOf(1, 3, 4, 7)
        view <- Gen.choose(0, 8)
        len <- Gen.choose(0, 20)
        events <- Gen.listOfN(
          len,
          for
            kind <- Gen.oneOf("pre-prepare", "prepare", "commit")
            from <- Gen.choose(0, totalNodes - 1)
            digest <- Gen.oneOf("d", "x")
          yield (kind, from, digest)
        )
      yield (totalNodes, view, events)
    forAll(genScenario) { case (totalNodes, view, events) =>
      val node = PbftNode(0, totalNodes)
      for step <- events.indices do
        events(step) match
          case ("pre-prepare", _, digest) => node.handlePrePrepare(view, 0, digest)
          case ("prepare", from, digest)  => node.handlePrepare(from, digest)
          case (_, from, digest)          => node.handleCommit(from, digest)

        val history = events.take(step + 1)
        val accepted = history.collectFirst { case ("pre-prepare", _, digest) => digest }
        def supporters(phase: String): Set[Int] =
          (0 until totalNodes).filter { n =>
            accepted.isDefined &&
            history.collectFirst { case (`phase`, `n`, digest) => digest } == accepted
          }.toSet
        val backups = supporters("prepare") - (view % totalNodes)
        val prepared = accepted.isDefined && backups.size >= 2 * node.f
        assertEquals(node.prepared, prepared)
        assertEquals(node.committed, prepared && supporters("commit").size >= 2 * node.f + 1)
    }
  }
