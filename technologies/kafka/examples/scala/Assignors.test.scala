package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class AssignorsSuite extends ScalaCheckSuite:
  private val memberNames: Gen[List[String]] =
    Gen
      .someOf("a", "b", "c", "d", "e", "f")
      .suchThat(_.nonEmpty)
      .flatMap(chosen => Gen.pick(chosen.size, chosen).map(_.toList))

  private def assertBalanced(assignment: Assignment, partitions: Int): Unit =
    val owned = assignment.values.flatten.toVector.sorted
    assertEquals(owned, Vector.range(0, partitions))
    val sizes = assignment.values.map(_.size)
    assert(sizes.max - sizes.min <= 1)

  private def owners(assignment: Assignment): Map[Int, String] =
    assignment.flatMap { case (member, partitions) =>
      partitions.map(_ -> member)
    }

  property(
    "every partition has exactly one owner and shares differ by at most one"
  ) {
    forAll(memberNames, memberNames, Gen.choose(0, 20)) {
      (before, after, partitions) =>
        val previous = rangeAssign(before, partitions)
        assertBalanced(previous, partitions)
        assertBalanced(rangeAssign(after, partitions), partitions)
        assertBalanced(stickyAssign(previous, after, partitions), partitions)
    }
  }

  property(
    "sticky assignment moves the smallest possible number of partitions"
  ) {
    forAll(memberNames, memberNames, Gen.choose(0, 20)) {
      (before, after, partitions) =>
        val previous = rangeAssign(before, partitions)
        val next = stickyAssign(previous, after, partitions)
        val old = owners(previous)
        val kept = owners(next).count { case (partition, member) =>
          old.get(partition).contains(member)
        }
        // Oracle: a balanced assignment has `remainder` shares of size + 1. Give them to the members
        // that can use them, and each member keeps at most min(owned, share).
        val share = partitions / after.size
        val remainder = partitions % after.size
        val owned =
          after.map(member => previous.getOrElse(member, Vector.empty).size)
        val base = owned.map(count => math.min(count, share)).sum
        val extra = math.min(remainder, owned.count(_ > share))
        assertEquals(kept, base + extra)
    }
  }

  test(
    "one new member moves two of six partitions when sticky and three with range"
  ) {
    val before = rangeAssign(Seq("a", "b"), 6)
    val old = owners(before)
    def moved(next: Assignment): Int =
      owners(next).count { case (partition, member) =>
        !old.get(partition).contains(member)
      }

    assertEquals(moved(stickyAssign(before, Seq("a", "b", "c"), 6)), 2)
    assertEquals(moved(rangeAssign(Seq("a", "b", "c"), 6)), 3)
  }

  test("range gives the first member the extra partition of every topic") {
    val perTopic = Vector.fill(10)(rangeAssign(Seq("a", "b"), 3))
    def total(member: String): Int = perTopic.map(_.apply(member).size).sum
    assertEquals(List(total("a"), total("b")), List(20, 10))
  }
