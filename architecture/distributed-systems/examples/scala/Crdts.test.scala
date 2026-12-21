package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CrdtsTest extends ScalaCheckSuite:

  private enum CEvent:
    case Add(elem: Int, tag: String)
    case Remove(elem: Int)

  private def buildFrom(
      events: Seq[CEvent]
  ): (ORSet[Int], Map[Int, Set[String]], Set[String]) =
    val set = ORSet[Int]()
    var adds = Map.empty[Int, Set[String]]
    var tombs = Set.empty[String]
    for event <- events do
      event match
        case CEvent.Add(elem, tag) =>
          set.add(elem, tag)
          adds = adds.updated(elem, adds.getOrElse(elem, Set.empty) + tag)
        case CEvent.Remove(elem) =>
          set.remove(elem)
          tombs ++= adds.getOrElse(elem, Set.empty)
    (set, adds, tombs)

  private def snapshot(set: ORSet[Int]): (Map[Int, Set[String]], Set[String]) =
    (
      set.addSet.toMap.map { case (k, v) => k -> v.toSet },
      set.tombstoneSet.toSet
    )

  private def unionOracle(
      states: Seq[(Map[Int, Set[String]], Set[String])]
  ): (Map[Int, Set[String]], Set[String]) =
    val adds = states.foldLeft(Map.empty[Int, Set[String]]) { case (acc, (m, _)) =>
      m.foldLeft(acc) { case (a, (k, tags)) =>
        a.updated(k, a.getOrElse(k, Set.empty) ++ tags)
      }
    }
    val tombs = states.foldLeft(Set.empty[String]) { case (acc, (_, t)) =>
      acc ++ t
    }
    (adds, tombs)

  private def oracleHas(
      state: (Map[Int, Set[String]], Set[String]),
      elem: Int
  ): Boolean =
    state._1
      .get(elem)
      .exists(tags => tags.exists(tag => !state._2.contains(tag)))

  test("OR-Set guarantees add-wins semantics during concurrent add/remove") {
    val s1 = ORSet[String]()
    val s2 = ORSet[String]()
    s1.add("apple", "tag_1")
    s2.merge(s1)
    assertEquals(s2.has("apple"), true)

    s1.remove("apple")
    s2.add("apple", "tag_2")
    s1.merge(s2)
    s2.merge(s1)

    assertEquals(s1.has("apple"), true)
    assertEquals(s2.has("apple"), true)
    assert(s1.tombstoneSet.contains("tag_1"))
    assert(!s1.tombstoneSet.contains("tag_2"))
    assert(s2.addSet("apple").contains("tag_2"))
  }

  test(
    "OR-Set edge cases: unknown remove, idempotent add, observed remove, re-add, tombstones"
  ) {
    val s = ORSet[Int]()
    assertEquals(s.has(1), false)
    s.remove(1)
    assertEquals(s.has(1), false)
    assertEquals(s.tombstoneSet.toSet, Set.empty[String])

    s.add(1, "t1")
    s.add(1, "t1")
    assertEquals(s.addSet(1).toSet, Set("t1"))
    assertEquals(s.has(1), true)

    s.remove(1)
    assertEquals(s.has(1), false)
    assert(s.addSet.contains(1)) // remove only creates tombstones, keeps addSet
    assert(s.tombstoneSet.contains("t1"))

    // Re-adding an already-tombstoned tag stays removed; a fresh tag revives the element.
    s.add(1, "t1")
    assertEquals(s.has(1), false)
    s.add(1, "t2")
    assertEquals(s.has(1), true)

    // Merge propagates tombstones.
    val other = ORSet[Int]()
    other.merge(s)
    assertEquals(other.has(1), true)
    s.remove(1)
    other.merge(s)
    assertEquals(other.has(1), false)
    assertEquals(other.addSet(1).toSet, Set("t1", "t2"))

    // Merge with an empty set is a no-op.
    val empty = ORSet[Int]()
    val copy = ORSet[Int]()
    copy.add(5, "tag")
    copy.merge(empty)
    assertEquals(copy.has(5), true)
    empty.merge(copy)
    assertEquals(empty.has(5), true)
    assertEquals(empty.tombstoneSet.toSet, Set.empty[String])
  }

  test("G-Counter merges commutatively and idempotently") {
    val n1 = GCounter("node1")
    val n2 = GCounter("node2")
    n1.inc(5)
    n2.inc(3)
    val m1 = GCounter.merge(n1, n2)
    val m2 = GCounter.merge(n2, n1)
    assertEquals(m1.value, 8)
    assertEquals(m2.value, 8)
    val idempotent = GCounter.merge(m1, m1)
    assertEquals(idempotent.value, 8)
    assertEquals(GCounter.merge(n1, GCounter("empty")).value, 5)
  }

  property(
    "OR-Set merge converges to the tag-union oracle regardless of order"
  ) {
    val genEvent = Gen.oneOf(
      for
        elem <- Gen.choose(0, 2)
        tag <- Gen.choose(0, 4)
      yield CEvent.Add(elem, s"t$tag"),
      Gen.choose(0, 2).map(CEvent.Remove(_))
    )
    val genEvents = Gen.choose(0, 6).flatMap(k => Gen.listOfN(k, genEvent))
    forAll(genEvents, genEvents, genEvents) { (e1, e2, e3) =>
      val (set1, m1, t1) = buildFrom(e1)
      val (_, m2, t2) = buildFrom(e2)
      val (_, m3, t3) = buildFrom(e3)
      assertEquals(snapshot(set1), (m1, t1))
      val expected123 = unionOracle(Seq((m1, t1), (m2, t2), (m3, t3)))
      val expected12 = unionOracle(Seq((m1, t1), (m2, t2)))
      val expected23 = unionOracle(Seq((m2, t2), (m3, t3)))

      // Commutativity: merge(a, b) == merge(b, a)
      val ab = buildFrom(e1)._1
      ab.merge(buildFrom(e2)._1)
      val ba = buildFrom(e2)._1
      ba.merge(buildFrom(e1)._1)
      assertEquals(snapshot(ab), expected12)
      assertEquals(snapshot(ba), expected12)

      // Idempotence: merge(a, a) == a
      val idem = buildFrom(e1)._1
      idem.merge(buildFrom(e1)._1)
      assertEquals(snapshot(idem), (m1, t1))

      // Associativity: (a merge b) merge c == a merge (b merge c)
      val left = buildFrom(e1)._1
      left.merge(buildFrom(e2)._1)
      left.merge(buildFrom(e3)._1)
      val right = buildFrom(e2)._1
      right.merge(buildFrom(e3)._1)
      val aThenRight = buildFrom(e1)._1
      aThenRight.merge(right)
      assertEquals(snapshot(left), expected123)
      assertEquals(snapshot(aThenRight), expected123)
      // Right side itself only merged b+c, check its state directly against oracle.
      val bc = buildFrom(e2)._1
      bc.merge(buildFrom(e3)._1)
      assertEquals(snapshot(bc), expected23)

      // Observable membership agrees with the oracle for every element.
      for elem <- 0 to 3 do
        assertEquals(
          left.has(elem),
          oracleHas(expected123, elem),
          s"elem $elem"
        )
        assertEquals(ab.has(elem), oracleHas(expected12, elem), s"elem $elem")
        assertEquals(set1.has(elem), oracleHas((m1, t1), elem), s"elem $elem")
    }
  }

  property("G-Counter merge is commutative, associative, and idempotent") {
    forAll(Gen.choose(0, 100), Gen.choose(0, 100), Gen.choose(0, 100)) { (v1, v2, v3) =>
      val a = GCounter("A")
      val b = GCounter("B")
      val c = GCounter("C")
      a.inc(v1)
      b.inc(v2)
      c.inc(v3)
      val ab = GCounter.merge(a, b)
      val ba = GCounter.merge(b, a)
      assertEquals(ab.value, ba.value)
      assertEquals(ab.value, v1 + v2)
      val abC = GCounter.merge(ab, c)
      val bc = GCounter.merge(b, c)
      val aBC = GCounter.merge(a, bc)
      assertEquals(abC.value, aBC.value)
      assertEquals(abC.value, v1 + v2 + v3)
      assertEquals(GCounter.merge(ab, ab).value, ab.value)
    }
  }
