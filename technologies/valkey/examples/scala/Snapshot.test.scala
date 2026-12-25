package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SnapshotSuite extends ScalaCheckSuite:
  test("a snapshot shows one moment, although clients go on writing"):
    val store = SnapshotStore()
    store.set("a", "1")
    store.set("b", "1")
    store.startSnapshot()
    assert(store.saveNext(), "a is saved, b is not")
    List("a", "b", "c").foreach(store.set(_, "2"))
    assertEquals(store.snapshot, Some(Map("a" -> "1", "b" -> "1")))
    assertEquals(store.get("b"), Some("2"))

  private val keys = List("a", "b", "c", "d")
  private val steps = Gen.listOf(
    Gen.zip(
      Gen.oneOf("set", "delete", "save"),
      Gen.oneOf(keys),
      Gen.numChar.map(_.toString)
    )
  )

  private def run(
      store: SnapshotStore,
      actions: List[(String, String, String)]
  ): Unit = actions.foreach:
    case ("set", key, value) => store.set(key, value)
    case ("delete", key, _)  => store.delete(key)
    case _                   => store.saveNext()

  property("a snapshot equals the state at its start for any order of steps"):
    forAll(steps, steps): (before, during) =>
      val store = SnapshotStore()
      run(store, before)
      val expected = keys.flatMap(key => store.get(key).map(key -> _)).toMap
      store.startSnapshot()
      run(store, during)
      while store.saveNext() do ()
      assertEquals(store.snapshot, Some(expected))
