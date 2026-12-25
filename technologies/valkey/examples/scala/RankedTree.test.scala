package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8
import java.util.Arrays
import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*
import scala.collection.mutable

class RankedTreeSuite extends ScalaCheckSuite:
  private final case class Entry(score: Double, member: String)

  private def byScoreThenMember(a: Entry, b: Entry): Int =
    val scoreOrder = java.lang.Double.compare(a.score, b.score)
    if scoreOrder != 0 then scoreOrder
    else
      Arrays.compareUnsigned(a.member.getBytes(UTF_8), b.member.getBytes(UTF_8))

  test("equal scores are ordered by the bytes of the member"):
    val tree = RankedTree(byScoreThenMember)
    for member <- List("b", "a", "Z", "player:9", "player:10") do
      tree.insert(Entry(5, member))
    val seen = (0 until tree.size).map(rank => tree.at(rank).map(_.member))
    assertEquals(
      seen.toList,
      List("Z", "a", "b", "player:10", "player:9").map(Some(_))
    )

  property("the tree gives the same positions as a sorted array"):
    val command = for
      insert <- Gen.oneOf(true, false)
      item <- Gen.choose(0, 60)
    yield (insert, item)
    val commands =
      Gen.choose(0, 300).flatMap(length => Gen.listOfN(length, command))
    forAll(Gen.choose(3, 6), commands): (capacity, steps) =>
      val tree = RankedTree[Int]((a, b) => a - b, capacity)
      val expected = mutable.Set.empty[Int]
      for (insert, item) <- steps do
        if insert then assertEquals(tree.insert(item), expected.add(item))
        else assertEquals(tree.delete(item), expected.remove(item))
      val sorted = expected.toVector.sorted
      assertEquals(tree.size, sorted.length)
      for (item, rank) <- sorted.zipWithIndex do
        assertEquals(tree.at(rank), Some(item))
        assertEquals(tree.rankOf(item), Some(rank))
      assertEquals(tree.at(sorted.length), None)
      assertEquals(tree.rankOf(61), None)
