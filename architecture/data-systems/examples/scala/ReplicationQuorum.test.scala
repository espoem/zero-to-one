package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ReplicationQuorumTest extends munit.ScalaCheckSuite:

  test("guarantees observing the latest write when W + R > N") {
    val cluster = new QuorumCluster(5)
    cluster.writeQuorum("x", "v1", 1, 5)
    val writeSuccess = cluster.writeQuorum("x", "v2", 2, 3, Some(Seq(0, 1, 2)))
    assertEquals(writeSuccess, true)

    val result = cluster.readQuorum("x", 3, Some(Seq(2, 3, 4)))
    assertEquals(result.map(_.value), Some("v2"))
    assertEquals(result.map(_.version), Some(2))
  }

  test("performs automatic read repair on stale replica nodes during read quorum") {
    val cluster = new QuorumCluster(3)
    cluster.writeQuorum("counter", "initial", 1, 3)
    cluster.writeQuorum("counter", "updated", 2, 2, Some(Seq(0, 1)))
    assertEquals(cluster.nodes(2).read("counter").map(_.version), Some(1))

    val result = cluster.readQuorum("counter", 2, Some(Seq(1, 2)), enableReadRepair = true)
    assertEquals(result.map(_.value), Some("updated"))
    assertEquals(cluster.nodes(2).read("counter").map(_.version), Some(2))
    assertEquals(cluster.nodes(2).read("counter").map(_.value), Some("updated"))
  }

  test("negative test: permits stale reads when W + R <= N") {
    val cluster = new QuorumCluster(5)
    cluster.writeQuorum("stock", "v1", 1, 5)
    cluster.writeQuorum("stock", "v2", 2, 2, Some(Seq(0, 1)))

    val result = cluster.readQuorum("stock", 2, Some(Seq(3, 4)), enableReadRepair = false)
    assertEquals(result.map(_.value), Some("v1"))
    assertEquals(result.map(_.version), Some(1))
  }

  test(
    "edge and negative cases: quorum failures, stale writes, equal versions, missing keys, and early stop"
  ) {
    val cluster = new QuorumCluster(3)
    val failure = intercept[IllegalStateException] {
      cluster.readQuorum("missing", 2, Some(Seq(0)))
    }
    assert(failure.getMessage.contains("Read quorum failed"))
    assert(failure.getMessage.contains("only 1 nodes available, required 2"))
    assertEquals(cluster.readQuorum("missing", 1, Some(Seq(0))), None)

    assertEquals(cluster.nodes(0).write("k", "v2", 2), true)
    assertEquals(cluster.nodes(0).write("k", "v1", 1), false)
    assertEquals(cluster.nodes(0).read("k"), Some(RecordVersion("v2", 2)))
    assertEquals(cluster.nodes(0).write("k", "v2b", 2), true)
    assertEquals(cluster.nodes(0).read("k"), Some(RecordVersion("v2b", 2)))

    val noQuorum = cluster.writeQuorum("k", "v3", 3, 2, Some(Seq(0)))
    assertEquals(noQuorum, false)
    assertEquals(cluster.nodes(0).read("k").map(_.version), Some(3))

    val early = new QuorumCluster(5)
    assertEquals(early.writeQuorum("k", "v1", 1, 2), true)
    assertEquals(early.nodes.take(2).flatMap(_.read("k")), Vector.fill(2)(RecordVersion("v1", 1)))
    assertEquals(early.nodes.drop(2).flatMap(_.read("k")), Vector.empty)

    val staleRepair = new QuorumCluster(3)
    staleRepair.nodes(0).write("z", "old", 1)
    staleRepair.nodes(1).write("z", "new", 2)
    val readNoRepair = staleRepair.readQuorum("z", 2, Some(Seq(0, 1)), enableReadRepair = false)
    assertEquals(readNoRepair, Some(RecordVersion("new", 2)))
    assertEquals(staleRepair.nodes(0).read("z"), Some(RecordVersion("old", 1)))
  }

  private val genScenario: Gen[(Int, Int, Int, List[List[Int]], List[Int])] =
    for
      n <- Gen.choose(3, 5)
      w <- Gen.choose(1, n)
      r <- Gen.choose(math.max(1, n - w + 1), n)
      writeCount <- Gen.choose(1, 5)
      targetSets <- Gen.listOfN(writeCount, Gen.pick(w, (0 until n).toList))
      readSet <- Gen.pick(r, (0 until n).toList)
    yield (n, w, r, targetSets.map(_.toList), readSet.toList)

  property(
    "when W + R > N read quorum observes the latest write and repairs every sampled replica"
  ) {
    forAll(genScenario) { case (n, w, r, targetSets, readSet) =>
      val cluster = new QuorumCluster(n)
      var finalVersion = 0
      var finalValue = ""

      targetSets.zipWithIndex.foreach { case (targets, index) =>
        finalVersion = index + 1
        finalValue = s"v$finalVersion"
        val acked = cluster.writeQuorum(
          "key",
          finalValue,
          finalVersion,
          w,
          Some(targets)
        )
        assertEquals(acked, true)
      }

      val result = cluster.readQuorum("key", r, Some(readSet), enableReadRepair = true)
      assertEquals(result, Some(RecordVersion(finalValue, finalVersion)))
      readSet.foreach { nodeId =>
        assertEquals(
          cluster.nodes(nodeId).read("key"),
          Some(RecordVersion(finalValue, finalVersion))
        )
      }
    }
  }
