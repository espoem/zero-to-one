package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ChunkMapSuite extends ScalaCheckSuite:
  private val map = ChunkMap(
    Vector(Chunk(0, 0), Chunk(10, 1), Chunk(20, 0), Chunk(30, 2))
  )

  test("a query with the shard key asks one shard"):
    assertEquals(map.shardsOf(12, 12), Vector(1))
    assertEquals(map.shardsOf(5, 25), Vector(0, 1))
    assertEquals(map.shardsOf(0, 99), Vector(0, 1, 2))

  test("growing keys all go to the last chunk"):
    assertEquals((100 to 110).map(map.shardOf).toSet, Set(2))

  test("a chunk with one key cannot be divided"):
    val small = map.split(11).split(12)
    assertEquals(small.split(11), small)

  test("a move changes the owner of one chunk"):
    val moved = map.split(15).move(15, 2)
    assertEquals(List(14, 15, 19, 20).map(moved.shardOf), List(1, 2, 2, 0))
    assertEquals(moved.version, 3)

  test("after a move the old shard still stores the documents"):
    val orders = ShardedCollection(2)
    (1 to 3).foreach(orders.insert)
    orders.split(2)
    orders.startMove(2, 1)
    orders.finishMove()
    assertEquals(orders.stored(0), Set(1, 2, 3))
    assertEquals(orders.find(0, 9), Vector(1, 2, 3))
    orders.removeOrphans()
    assertEquals(orders.stored(0), Set(1))

  property("every document is found exactly once at any moment"):
    val step = Gen.zip(Gen.choose(0, 4), Gen.choose(0, 9), Gen.choose(0, 2))
    forAll(Gen.listOf(step)) { steps =>
      val orders = ShardedCollection(3)
      var inserted = Set.empty[Int]
      var moving = false
      for (action, key, to) <- steps do
        action match
          case 0 =>
            orders.insert(key)
            inserted += key
          case 1 => if !moving then orders.split(key)
          case 2 =>
            orders.startMove(key, to)
            moving = true
          case 3 =>
            orders.finishMove()
            moving = false
          case _ => orders.removeOrphans()
        assertEquals(orders.find(0, 9), inserted.toVector.sorted)
    }
