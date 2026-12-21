package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PaxosTest extends ScalaCheckSuite:

  test(
    "Single-decree Paxos reaches consensus and later proposer adopts chosen value"
  ) {
    val cluster = PaxosCluster(3)
    val p1 = cluster.prepare(1, Seq(0, 1))
    assertEquals(p1.ok, true)
    assertEquals(p1.maxVal, None)
    assertEquals(p1.maxNum, 0)

    assertEquals(cluster.accept(1, "ValueA", Seq(0, 1)), true)

    val p2 = cluster.prepare(2, Seq(1, 2))
    assertEquals(p2.ok, true)
    assertEquals(p2.maxVal, Some("ValueA"))
    assertEquals(p2.maxNum, 1)

    val chosenVal = p2.maxVal.getOrElse("ValueB")
    assertEquals(chosenVal, "ValueA")
    assertEquals(cluster.accept(2, chosenVal, Seq(1, 2)), true)
    assertEquals(cluster.acceptors(0).acceptedVal, Some("ValueA"))
    assertEquals(cluster.acceptors(1).acceptedVal, Some("ValueA"))
    assertEquals(cluster.acceptors(2).acceptedVal, Some("ValueA"))
  }

  test(
    "Paxos edge cases: promise/accept thresholds, partial mutation, maxNum selection"
  ) {
    val cluster = PaxosCluster(3)
    // A prepare that fails quorum still promises on the acceptors it reached.
    val failedPrepare = cluster.prepare(1, Seq(0))
    assertEquals(failedPrepare.ok, false)
    assertEquals(cluster.acceptors(0).promisedNum, 1)
    assertEquals(cluster.acceptors(1).promisedNum, 0)

    // Same or lower proposal number no longer promises.
    val stale = cluster.prepare(1, Seq(0, 1, 2))
    assertEquals(
      stale.ok,
      true
    ) // nodes 1 and 2 promise, still reaches quorum 2
    val staleAgain = cluster.prepare(1, Seq(0, 1, 2))
    assertEquals(staleAgain.ok, false)
    assertEquals(cluster.acceptors(0).promisedNum, 1)

    // Accept requires proposalNum >= promisedNum.
    assertEquals(cluster.accept(0, "too-old", Seq(0, 1, 2)), false)
    assertEquals(cluster.acceptors.forall(_.acceptedVal.isEmpty), true)
    assertEquals(cluster.accept(1, "v1", Seq(0, 1)), true)
    assertEquals(cluster.acceptors(0).acceptedNum, 1)
    assertEquals(cluster.acceptors(0).acceptedVal, Some("v1"))
    assertEquals(cluster.acceptors(2).acceptedVal, None)

    // Failed accept quorum still mutates acceptors that accepted.
    val partialAccept = cluster.accept(2, "v2", Seq(2))
    assertEquals(partialAccept, false)
    assertEquals(cluster.acceptors(2).acceptedNum, 2)
    assertEquals(cluster.acceptors(2).acceptedVal, Some("v2"))

    // Prepare only reports highest acceptedNum among acceptors that promised.
    val second = cluster.prepare(3, Seq(1, 2))
    assertEquals(second.ok, true)
    assertEquals(second.maxNum, 2)
    assertEquals(second.maxVal, Some("v2"))

    // Acceptor 0 and 1 rejected proposal 3 because they promised 5; only node 2 promised.
    val fresh = PaxosCluster(3)
    fresh.prepare(5, Seq(0))
    fresh.accept(5, "A", Seq(0))
    fresh.prepare(5, Seq(1))
    fresh.accept(5, "B", Seq(1))
    val rejected = fresh.prepare(3, Seq(0, 1, 2))
    assertEquals(rejected.ok, false)
    assertEquals(rejected.maxNum, 0)
    assertEquals(rejected.maxVal, None)
  }

  test("Flexible Paxos quorum validator requires non-empty intersection") {
    val q1 = Set(0, 1, 2, 3, 4)
    val q2 = Set(4, 5)
    assertEquals(validateFlexibleQuorums(q1, q2), true)
    assertEquals(validateFlexibleQuorums(Set(0, 1, 2), Set(3, 4, 5)), false)
    assertEquals(validateFlexibleQuorums(Set.empty, Set(1)), false)
    assertEquals(validateFlexibleQuorums(Set(1), Set.empty), false)
  }

  property(
    "Paxos prepare matches an independent state oracle on random setups"
  ) {
    val genAcceptor =
      for
        promised <- Gen.choose(0, 5)
        acceptedNum <- Gen.choose(0, 5)
        acceptedVal <- Gen
          .choose(0, 3)
          .map(i => if i == 0 then None else Some(s"v$i"))
      yield (promised, acceptedNum, acceptedVal)
    val genScenario =
      for
        count <- Gen.oneOf(3, 5)
        states <- Gen.listOfN(count, genAcceptor)
        proposal <- Gen.choose(0, 7)
        mask <- Gen.choose(0, (1 << count) - 1)
      yield
        val indices = (0 until count).filter(i => ((mask >> i) & 1) != 0)
        (
          states.map { case (p, n, v) => AcceptorState(p, n, v) },
          proposal,
          indices
        )
    forAll(genScenario) { case (states, proposal, indices) =>
      val cluster = PaxosCluster(states.length)
      for (s, i) <- states.zipWithIndex do
        cluster.acceptors(i).promisedNum = s.promisedNum
        cluster.acceptors(i).acceptedNum = s.acceptedNum
        cluster.acceptors(i).acceptedVal = s.acceptedVal
      val old = states.map(s => (s.promisedNum, s.acceptedNum, s.acceptedVal))
      var promises = 0
      var maxNum = 0
      var maxVal: Option[String] = None
      for idx <- indices do
        val (p, n, v) = old(idx)
        if proposal > p then
          promises += 1
          if n > maxNum then
            maxNum = n
            maxVal = v
      val quorum = states.length / 2 + 1
      val result = cluster.prepare(proposal, indices)
      assertEquals(result.ok, promises >= quorum)
      assertEquals(result.maxNum, maxNum)
      assertEquals(result.maxVal, maxVal)
      for ((p, n, v), i) <- old.zipWithIndex do
        val a = cluster.acceptors(i)
        val expectedPromised =
          if indices.contains(i) && proposal > p then proposal else p
        assertEquals(a.promisedNum, expectedPromised)
        assertEquals(a.acceptedNum, n)
        assertEquals(a.acceptedVal, v)
    }
  }

  property(
    "Paxos accept matches an independent state oracle on random setups"
  ) {
    val genAcceptor =
      for
        promised <- Gen.choose(0, 5)
        acceptedNum <- Gen.choose(0, 5)
        acceptedVal <- Gen
          .choose(0, 3)
          .map(i => if i == 0 then None else Some(s"v$i"))
      yield (promised, acceptedNum, acceptedVal)
    val genScenario =
      for
        count <- Gen.oneOf(3, 5)
        states <- Gen.listOfN(count, genAcceptor)
        proposal <- Gen.choose(0, 7)
        mask <- Gen.choose(0, (1 << count) - 1)
        value <- Gen.oneOf("X", "Y", "Z")
      yield
        val indices = (0 until count).filter(i => ((mask >> i) & 1) != 0)
        (
          states.map { case (p, n, v) => AcceptorState(p, n, v) },
          proposal,
          indices,
          value
        )
    forAll(genScenario) { case (states, proposal, indices, value) =>
      val cluster = PaxosCluster(states.length)
      for (s, i) <- states.zipWithIndex do
        cluster.acceptors(i).promisedNum = s.promisedNum
        cluster.acceptors(i).acceptedNum = s.acceptedNum
        cluster.acceptors(i).acceptedVal = s.acceptedVal
      val old = states.map(s => (s.promisedNum, s.acceptedNum, s.acceptedVal))
      val acceptedIdx = indices.filter(idx => proposal >= old(idx)._1)
      val quorum = states.length / 2 + 1
      val result = cluster.accept(proposal, value, indices)
      assertEquals(result, acceptedIdx.length >= quorum)
      for ((p, n, v), i) <- old.zipWithIndex do
        val a = cluster.acceptors(i)
        if indices.contains(i) && proposal >= p then
          assertEquals(a.promisedNum, proposal)
          assertEquals(a.acceptedNum, proposal)
          assertEquals(a.acceptedVal, Some(value))
        else
          assertEquals(a.promisedNum, p)
          assertEquals(a.acceptedNum, n)
          assertEquals(a.acceptedVal, v)
    }
  }

  property(
    "Paxos safety: once a value is chosen, no later quorum accepts a different value"
  ) {
    def genQuorum(n: Int, minSize: Int): Gen[Seq[Int]] =
      Gen
        .choose(0, (1 << n) - 1)
        .map(mask => (0 until n).filter(i => ((mask >> i) & 1) != 0))
        .filter(_.length >= minSize)
    val genScenario =
      for
        n <- Gen.oneOf(3, 5)
        quorum = n / 2 + 1
        genQ = genQuorum(n, quorum)
        len <- Gen.choose(1, 8)
        steps <- Gen.listOfN(
          len,
          for
            pq <- genQ
            aq <- genQ
            value <- Gen.oneOf("A", "B", "C", "D")
          yield (pq, aq, value)
        )
      yield (n, steps)
    forAll(genScenario) { case (n, steps) =>
      val cluster = PaxosCluster(n)
      var chosen: Option[String] = None
      var proposal = 0
      for (pq, aq, newValue) <- steps do
        proposal += 1
        val p = cluster.prepare(proposal, pq)
        if p.ok then
          val value = p.maxVal.getOrElse(newValue)
          if cluster.accept(proposal, value, aq) then
            chosen match
              case Some(previous) => assertEquals(value, previous)
              case None           => chosen = Some(value)
    }
  }

  property(
    "Flexible Paxos: any two quorums whose sizes sum above N must intersect"
  ) {
    val genPair =
      for
        n <- Gen.choose(1, 6)
        m1 <- Gen.choose(0, (1 << n) - 1)
        m2 <- Gen.choose(0, (1 << n) - 1)
      yield
        val q1 = (0 until n).filter(i => ((m1 >> i) & 1) != 0).toSet
        val q2 = (0 until n).filter(i => ((m2 >> i) & 1) != 0).toSet
        (n, q1, q2)
    forAll(genPair) { case (n, q1, q2) =>
      val intersects = q1.exists(q2.contains)
      assertEquals(validateFlexibleQuorums(q1, q2), intersects)
      if q1.size + q2.size > n then assert(intersects, s"q1=$q1 q2=$q2 n=$n")
    }
  }
