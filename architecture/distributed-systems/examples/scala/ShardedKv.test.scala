package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ShardedKvTest extends ScalaCheckSuite:

  private enum GroupOp:
    case Put(shard: Int, key: String, value: String)
    case Get(shard: Int, key: String)
    case Freeze(shard: Int)

  test("routes shards to assigned replica groups") {
    val controller = ShardController(10)
    assertEquals(controller.reassignShard(1, 200), 2)
    assertEquals(controller.getGroupForShard(0), 100)
    assertEquals(controller.getGroupForShard(1), 200)

    val group100 = ReplicaGroup(100, Seq(0))
    val group200 = ReplicaGroup(200, Seq(1))

    assertEquals(group100.put(0, "order_123", "DetailsA"), true)
    assertEquals(group100.get(0, "order_123"), Some("DetailsA"))

    assertEquals(group100.put(1, "order_456", "DetailsB"), false)
    assertEquals(group200.put(1, "order_456", "DetailsB"), true)
    assertEquals(group200.get(1, "order_456"), Some("DetailsB"))
    assertEquals(group100.get(1, "order_456"), None)
  }

  test("shard migration freezes source group and transfers snapshot") {
    val group100 = ReplicaGroup(100, Seq(0))
    val group200 = ReplicaGroup(200, Seq.empty)
    assertEquals(group100.put(0, "user_profile", "ActiveProfileData"), true)

    val snapshot = group100.freezeAndExtractShard(0)
    assertEquals(snapshot, Map("user_profile" -> "ActiveProfileData"))
    assertEquals(group100.put(0, "user_profile", "NewStaleData"), false)
    assertEquals(group100.get(0, "user_profile"), None)

    group200.assignShard(0, snapshot)
    assertEquals(group200.get(0, "user_profile"), Some("ActiveProfileData"))
    assertEquals(group200.put(0, "user_profile", "UpdatedProfileData"), true)
    assertEquals(group200.get(0, "user_profile"), Some("UpdatedProfileData"))
  }

  test(
    "ReplicaGroup edge cases: unknown shards, double freeze, shared store, snapshot isolation"
  ) {
    val controller = ShardController(4)
    assertEquals(controller.getGroupForShard(0), 100)
    assertEquals(controller.getGroupForShard(99), 100)
    assertEquals(controller.reassignShard(2, 300), 2)
    assertEquals(controller.reassignShard(3, 400), 3)
    assertEquals(controller.getGroupForShard(2), 300)

    val group = ReplicaGroup(1, Seq(0, 1))
    assertEquals(group.get(0, "missing"), None)
    val threw = intercept[IllegalStateException] {
      group.freezeAndExtractShard(5)
    }
    assert(threw.getMessage.contains("does not own shard 5"))

    assertEquals(group.put(0, "a", "1"), true)
    assertEquals(group.put(1, "b", "2"), true)
    assertEquals(group.put(2, "c", "3"), false)
    assertEquals(group.get(2, "c"), None)

    // The store is group-wide, so freezing shard 0 extracts all keys and snapshots are immutable.
    val snap0 = group.freezeAndExtractShard(0)
    assertEquals(snap0, Map("a" -> "1", "b" -> "2"))
    val refreeze = intercept[IllegalStateException] {
      group.freezeAndExtractShard(0)
    }
    assert(refreeze.getMessage.contains("Group 1 does not own shard 0"))
    assertEquals(group.put(0, "a", "blocked"), false)
    assertEquals(group.put(1, "a", "other"), true)
    assertEquals(snap0("a"), "1")
    assertEquals(group.get(1, "a"), Some("other"))

    val target = ReplicaGroup(2, Seq.empty)
    target.assignShard(0, snap0)
    assertEquals(target.get(0, "a"), Some("1"))
    assertEquals(target.get(0, "b"), Some("2"))
    // assignShard merges snapshots into the group store rather than clearing it.
    target.assignShard(0, Map("a" -> "9"))
    assertEquals(target.get(0, "a"), Some("9"))
    assertEquals(target.get(0, "b"), Some("2"))
    assertEquals(target.put(0, "c", "3"), true)
    assertEquals(target.get(0, "c"), Some("3"))
  }

  property(
    "ReplicaGroup put/get/freeze semantics match a naive active-shard oracle"
  ) {
    val genOp = Gen.oneOf(
      for
        shard <- Gen.choose(0, 2)
        key <- Gen.choose(0, 2)
        value <- Gen.choose(0, 2)
      yield GroupOp.Put(shard, s"k$key", s"v$value"),
      for
        shard <- Gen.choose(0, 2)
        key <- Gen.choose(0, 2)
      yield GroupOp.Get(shard, s"k$key"),
      Gen.choose(0, 2).map(GroupOp.Freeze(_))
    )
    val genScenario =
      for
        mask <- Gen.choose(0, (1 << 3) - 1)
        len <- Gen.choose(0, 10)
        ops <- Gen.listOfN(len, genOp)
      yield (mask, ops)
    forAll(genScenario) { case (mask, ops) =>
      val initial = (0 until 3).filter(i => ((mask >> i) & 1) != 0)
      val group = ReplicaGroup(7, initial)
      var active = initial.toSet
      var store = Map.empty[String, String]
      for op <- ops do
        op match
          case GroupOp.Put(shard, key, value) =>
            val result = group.put(shard, key, value)
            if active.contains(shard) then
              assertEquals(result, true)
              store = store.updated(key, value)
            else assertEquals(result, false)
            assertEquals(
              group.get(shard, key),
              if active.contains(shard) then store.get(key) else None
            )
          case GroupOp.Get(shard, key) =>
            assertEquals(
              group.get(shard, key),
              if active.contains(shard) then store.get(key) else None
            )
          case GroupOp.Freeze(shard) =>
            if active.contains(shard) then
              val snapshot = group.freezeAndExtractShard(shard)
              assertEquals(snapshot, store)
              active -= shard
              assertEquals(group.put(shard, "probe", "x"), false)
              assertEquals(group.get(shard, "probe"), None)
            else
              val threw =
                try
                  group.freezeAndExtractShard(shard)
                  false
                catch case _: IllegalStateException => true
              assert(threw)
    }
  }

  property("shard handoff preserves every key and freezes the source") {
    val genPairs = Gen.listOf(
      for
        key <- Gen.choose(0, 3)
        value <- Gen.choose(0, 3)
      yield (s"k$key", s"v$value")
    )
    forAll(genPairs) { pairs =>
      val source = ReplicaGroup(100, Seq(0))
      var expected = Map.empty[String, String]
      for (key, value) <- pairs do
        assertEquals(source.put(0, key, value), true)
        expected = expected.updated(key, value)
      val snapshot = source.freezeAndExtractShard(0)
      assertEquals(snapshot, expected)
      assertEquals(source.put(0, "k0", "blocked"), false)
      for (key, _) <- expected do assertEquals(source.get(0, key), None)

      val target = ReplicaGroup(200, Seq.empty)
      assertEquals(target.get(0, "k0"), None)
      target.assignShard(0, snapshot)
      for (key, value) <- expected do assertEquals(target.get(0, key), Some(value))
      if expected.nonEmpty then
        val (key, value) = expected.head
        assertEquals(target.put(0, key, "changed"), true)
        assertEquals(target.get(0, key), Some("changed"))
        assertEquals(snapshot(key), value)
      // Target is now the owner and can freeze the shard.
      val second = target.freezeAndExtractShard(0)
      assertEquals(second.keySet, expected.keySet)
    }
  }

  property(
    "ShardController reassignment increments configNum and routes shards"
  ) {
    val genScenario =
      for
        numShards <- Gen.choose(1, 6)
        len <- Gen.choose(0, 8)
        ops <- Gen.listOfN(
          len,
          for
            shard <- Gen.choose(0, numShards - 1)
            group <- Gen.choose(200, 500)
          yield (shard, group)
        )
      yield (numShards, ops)
    forAll(genScenario) { case (numShards, ops) =>
      val controller = ShardController(numShards)
      val groups = Array.fill(numShards)(100)
      var config = 1
      for shard <- 0 until numShards do assertEquals(controller.getGroupForShard(shard), 100)
      for (shard, group) <- ops do
        config += 1
        assertEquals(controller.reassignShard(shard, group), config)
        groups(shard) = group
        assertEquals(controller.getGroupForShard(shard), group)
      for i <- 0 until numShards do assertEquals(controller.getGroupForShard(i), groups(i))
      assertEquals(controller.getGroupForShard(numShards + 5), 100)
    }
  }
