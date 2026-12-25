package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ReplicaSetSuite extends ScalaCheckSuite:
  /** Three members; member 0 is the primary of term 1. */
  private def started() =
    val set = ReplicaSet(3)
    assert(set.elect(0, Set(1, 2)))
    set

  test("a write that only the old primary has is undone when it returns"):
    val set = started()
    assert(set.write(0))
    assertEquals(set.confirmed(0), 0)
    assert(set.elect(1, Set(2)))
    assert(set.write(1))
    assertEquals(set.sync(0, 1), 1)
    assertEquals(set.member(0), Member(2, false, Vector(2)))

  test("a member that misses a confirmed write cannot become primary"):
    val set = started()
    assert(set.write(0))
    assertEquals(set.sync(1, 0), 0)
    assertEquals(set.confirmed(0), 1)
    assert(!set.elect(2, Set(0, 1)))

  test("an old primary accepts writes but cannot confirm them"):
    val set = started()
    assert(set.elect(1, Set(2)))
    assert(set.write(0))
    assertEquals(set.confirmed(0), 0)

  test("a new primary confirms old writes only together with a new one"):
    val set = started()
    assert(set.write(0))
    assert(set.elect(0, Set(1)))
    assertEquals(set.sync(1, 0), 0)
    assertEquals(set.confirmed(0), 0)
    assert(set.write(0))
    assertEquals(set.sync(1, 0), 0)
    assertEquals(set.confirmed(0), 2)

  property("confirmed writes stay on more than half of the members"):
    val member = Gen.choose(0, 4)
    val others = Gen.nonEmptyContainerOf[Set, Int](member)
    forAll(Gen.listOf(Gen.zip(Gen.choose(0, 3), member, others))) { steps =>
      val set = ReplicaSet(5)
      var safe = Vector.empty[Int]
      for (action, id, others) <- steps do
        val _ = action match
          case 0 => set.elect(id, others - id)
          case 1 => set.write(id)
          case _ => set.sync(id, others.min)
        for primary <- 0 to 4 do
          val confirmed = set.member(primary).log.take(set.confirmed(primary))
          if confirmed.size > safe.size then safe = confirmed
        assert((0 to 4).count(set.member(_).log.startsWith(safe)) >= 3)
    }
