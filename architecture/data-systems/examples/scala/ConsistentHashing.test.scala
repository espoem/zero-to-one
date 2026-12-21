package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ConsistentHashingTest extends munit.ScalaCheckSuite:

  test("matches the TypeScript unsigned FNV-1a plus Murmur3 avalanche hash vectors") {
    val ring = new ConsistentHashRing(50)
    assertEquals(ring.hash("node-A#vn0"), 3628776462L)
    assertEquals(ring.hash("key_0"), 627978822L)
    assertEquals(ring.hash("node-B#vn1"), 614359252L)
    assertEquals(ring.hash(""), 2872998923L)
    assert(ring.hash("any-key") >= 0L)
    assert(ring.hash("any-key") <= 0xffffffffL)
  }

  test("distributes keys across physical nodes with balanced variance") {
    val ring = new ConsistentHashRing(128)
    val nodes = Vector("node-A", "node-B", "node-C", "node-D")
    nodes.foreach(ring.addNode)

    val distribution = scala.collection.mutable.Map.empty[String, Int]
    nodes.foreach(node => distribution(node) = 0)

    val totalKeys = 10000
    for i <- 0 until totalKeys do
      val target = ring.getNode(s"key_$i")
      distribution(target) = distribution(target) + 1

    val expectedAverage = totalKeys.toDouble / nodes.length
    distribution.foreach { case (node, count) =>
      val deviation = math.abs(count - expectedAverage) / expectedAverage
      assert(
        deviation < 0.25,
        s"Node $node has $count keys (expected ~$expectedAverage, deviation ${deviation * 100}%)"
      )
    }
  }

  test("demonstrates minimal key migration when adding a new node") {
    val ring = new ConsistentHashRing(128)
    val initialNodes = Vector("node-1", "node-2", "node-3", "node-4")
    initialNodes.foreach(ring.addNode)

    val totalKeys = 5000
    val initialAssignments = (0 until totalKeys).map { i =>
      val key = s"user_$i"
      key -> ring.getNode(key)
    }.toMap

    ring.addNode("node-5")
    var migratedKeys = 0
    for i <- 0 until totalKeys do
      val key = s"user_$i"
      val newAssignment = ring.getNode(key)
      if newAssignment != initialAssignments(key) then
        migratedKeys += 1
        assertEquals(newAssignment, "node-5")

    val migrationFraction = migratedKeys.toDouble / totalKeys
    assert(
      migrationFraction > 0.12 && migrationFraction < 0.28,
      s"Migrated fraction was ${migrationFraction * 100}% (expected ~20%)"
    )
  }

  test("edge and negative cases: empty ring, removal, wrap-around, and zero vnodes") {
    val empty = new ConsistentHashRing(4)
    val error = intercept[IllegalStateException] {
      empty.getNode("key")
    }
    assertEquals(error.getMessage, "Ring is empty")

    val zero = new ConsistentHashRing(0)
    zero.addNode("node-A")
    assertEquals(zero.ringSize, 0)
    intercept[IllegalStateException] {
      zero.getNode("key")
    }

    val ring = new ConsistentHashRing(2)
    ring.addNode("A")
    ring.addNode("B")
    assertEquals(ring.ringSize, 4)
    val entries = ring.ringSnapshot
    assertEquals(entries.map(_.hash), entries.map(_.hash).sorted)
    assert(ring.getNode("key").nonEmpty)
    ring.removeNode("missing")
    assertEquals(ring.ringSize, 4)

    val maxHashEntry = entries.maxBy(_.hash)
    val keysRoutingToWrap = (0 until 200).map(i => s"probe-$i")
    assert(keysRoutingToWrap.forall(key => Option(ring.getNode(key)).isDefined))
    assert(maxHashEntry.hash <= 0xffffffffL)

    ring.removeNode("A")
    assertEquals(ring.ringSize, 2)
    for i <- 0 until 200 do assertEquals(ring.getNode(s"probe-$i"), "B")
    ring.removeNode("B")
    assertEquals(ring.ringSize, 0)
    intercept[IllegalStateException] {
      ring.getNode("probe")
    }
  }

  private val genRingCase: Gen[(Int, List[String], List[String])] =
    for
      vnodes <- Gen.choose(1, 8)
      nodeCount <- Gen.choose(1, 4)
      nodes <- Gen.pick(nodeCount, List("node-A", "node-B", "node-C", "node-D")).map(_.toList)
      keyCount <- Gen.choose(0, 30)
      keys <- Gen.listOfN(keyCount, Gen.choose(0, 1000).map(i => s"key_$i"))
    yield (vnodes, nodes, keys)

  property("lookup matches a linear scan over the sorted ring for arbitrary keys") {
    forAll(genRingCase) { case (vnodes, nodes, keys) =>
      val ring = new ConsistentHashRing(vnodes)
      nodes.foreach(ring.addNode)

      val entries = ring.ringSnapshot
      assertEquals(entries.length, vnodes * nodes.length)
      assertEquals(entries.map(_.hash), entries.map(_.hash).sorted)

      keys.foreach { key =>
        val keyHash = ring.hash(key)
        val expected = entries.find(_.hash >= keyHash).getOrElse(entries.head).node
        assertEquals(ring.getNode(key), expected)
        assert(nodes.contains(expected))
      }
    }
  }

  property("adding a node only migrates keys to that node and removing restores prior routing") {
    forAll(genRingCase) { case (vnodes, nodes, keys) =>
      val ring = new ConsistentHashRing(vnodes)
      nodes.foreach(ring.addNode)
      val before = keys.map(key => key -> ring.getNode(key)).toMap

      ring.addNode("node-new")
      keys.foreach { key =>
        val after = ring.getNode(key)
        assert(after == before(key) || after == "node-new")
      }

      ring.removeNode("node-new")
      keys.foreach { key =>
        assertEquals(ring.getNode(key), before(key))
      }
    }
  }
