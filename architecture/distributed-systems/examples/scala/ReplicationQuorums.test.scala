package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ReplicationQuorumsTest extends ScalaCheckSuite:

  test("naive quorum without read-repair shows the new-then-old anomaly") {
    val reg = AbdRegister(3)
    assertEquals(reg.N, 3)
    assertEquals(reg.R, 2)
    assertEquals(reg.W, 2)

    reg.replicas(0).version = 1
    reg.replicas(0).value = 1

    assertEquals(reg.readNaive(Seq(0, 1)), 1)
    assertEquals(reg.readNaive(Seq(1, 2)), 0)
  }

  test("ABD read-with-repair restores linearizability") {
    val reg = AbdRegister(3)
    reg.replicas(0).version = 1
    reg.replicas(0).value = 1

    assertEquals(reg.readWithRepair(Seq(0, 1), Seq(1, 2)), 1)
    assertEquals(reg.replicas(1).version, 1)
    assertEquals(reg.replicas(1).value, 1)
    assertEquals(reg.readWithRepair(Seq(1, 2), Seq(1, 2)), 1)
  }

  test(
    "ABD write discovers max version in quorum and overwrites only that quorum"
  ) {
    val reg = AbdRegister(3)
    assertEquals(reg.write(5, Seq(0, 1)), 1)
    assertEquals(reg.replicas(0).version, 1)
    assertEquals(reg.replicas(1).value, 5)
    assertEquals(reg.replicas(2).version, 0)

    assertEquals(reg.write(7, Seq(1, 2)), 2)
    assertEquals(reg.replicas(1).version, 2)
    assertEquals(reg.replicas(2).version, 2)
    assertEquals(reg.replicas(2).value, 7)
    assertEquals(reg.replicas(0).version, 1)
    assertEquals(reg.replicas(0).value, 5)

    // A pre-existing higher version on a quorum member forces next version above it.
    val seeded = AbdRegister(3)
    seeded.replicas(1).version = 5
    seeded.replicas(1).value = 99
    assertEquals(seeded.write(42, Seq(1, 2)), 6)
    assertEquals(seeded.replicas(1).version, 6)
    assertEquals(seeded.replicas(1).value, 42)
    assertEquals(seeded.replicas(2).version, 6)
    assertEquals(seeded.replicas(2).value, 42)
    assertEquals(seeded.replicas(0).version, 0)
  }

  test("ABD edge cases: empty quorum, single replica, default initial state") {
    val empty = AbdRegister(3)
    assertEquals(empty.write(9, Seq.empty), 1)
    assertEquals(
      empty.replicas.forall(r => r.version == 0 && r.value == 0),
      true
    )
    assertEquals(empty.readWithRepair(Seq.empty, Seq(0, 1)), 0)
    assertEquals(empty.replicas(0).version, 0)
    assertEquals(empty.readNaive(Seq.empty), 0)

    val single = AbdRegister(1)
    assertEquals(single.R, 1)
    assertEquals(single.W, 1)
    assertEquals(single.write(11, Seq(0)), 1)
    assertEquals(single.readWithRepair(Seq(0), Seq(0)), 11)

    // Repair only raises stale versions; newer entries are never overwritten.
    val reg = AbdRegister(3)
    reg.replicas(0).version = 2
    reg.replicas(0).value = 20
    reg.replicas(1).version = 3
    reg.replicas(1).value = 30
    assertEquals(reg.readWithRepair(Seq(0), Seq(1, 2)), 20)
    // maxVer=2 from node 0; node 1 has version 3 (>2) so is not downgraded
    assertEquals(reg.replicas(1).version, 3)
    assertEquals(reg.replicas(1).value, 30)
    assertEquals(reg.replicas(2).version, 2)
    assertEquals(reg.replicas(2).value, 20)
  }

  test("chain replication serves reads at the tail after write") {
    val chain = ChainReplication(3)
    assertEquals(chain.readTail(), 0)
    assertEquals(chain.write(42), true)
    assertEquals(chain.readTail(), 42)
    assertEquals(ChainReplication(1).readTail(), 0)
  }

  property(
    "ABD with majority quorums is linearizable and versions advance monotonically"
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
          Gen.oneOf(
            for
              q <- genQ
              value <- Gen.choose(0, 50)
            yield (0, value, q, Seq.empty[Int]),
            for
              rq <- genQ
              repair <- genQ
            yield (1, 0, rq, repair)
          )
        )
      yield (n, steps)
    forAll(genScenario) { case (n, steps) =>
      val reg = AbdRegister(n)
      var latest = 0
      var expectedVersion = 0
      for (kind, value, q1, q2) <- steps do
        if kind == 0 then
          expectedVersion += 1
          val version = reg.write(value, q1)
          assertEquals(
            version,
            expectedVersion,
            s"write value=$value quorum=$q1"
          )
          latest = value
          for idx <- q1 do
            assertEquals(reg.replicas(idx).version, expectedVersion)
            assertEquals(reg.replicas(idx).value, value)
        else
          val got = reg.readWithRepair(q1, q2)
          assertEquals(
            got,
            latest,
            s"read quorum=$q1 repair=$q2 latest=$latest"
          )
          assert(reg.replicas.forall(_.version <= expectedVersion))
    }
  }
