package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.util.Try

class SnapshotStoreSuite extends ScalaCheckSuite:
  private def storeWith(values: (String, Int)*) =
    val store = SnapshotStore()
    store.begin("setup")
    values.foreach((key, value) => store.write("setup", key, value))
    store.commit("setup")
    store

  test("a transaction does not see what others commit after its start"):
    val store = storeWith("a" -> 1)
    store.begin("reader")
    store.begin("writer")
    store.write("writer", "a", 2)
    store.commit("writer")
    assertEquals(store.read("reader", "a"), Some(1))

  test("the second writer is aborted, also after the first one has committed"):
    val store = storeWith("a" -> 1)
    List("first", "second", "third").foreach(store.begin)
    store.write("first", "a", 2)
    val _ = intercept[WriteConflict](store.write("second", "a", 3))
    store.commit("first")
    val _ = intercept[WriteConflict](store.write("third", "a", 4))
    assert(!store.isOpen("third"))

  test(
    "two transactions that write different values can break a rule together"
  ):
    val store = storeWith("ada" -> 1, "bob" -> 1)
    for (name, other) <- List("ada" -> "bob", "bob" -> "ada") do
      store.begin(name)
      assertEquals(store.read(name, other), Some(1))
    List("ada", "bob").foreach(name => store.write(name, name, 0))
    List("ada", "bob").foreach(store.commit)
    assertEquals(List("ada", "bob").flatMap(store.committed), List(0, 0))

  property("money is neither lost nor created by any mixture of transfers"):
    val account = Gen.oneOf("a", "b", "c")
    val step =
      Gen.zip(Gen.oneOf("t1", "t2", "t3"), account, account, Gen.choose(0, 2))
    forAll(Gen.listOf(step)) { steps =>
      val store = storeWith("a" -> 10, "b" -> 10, "c" -> 10)
      for (name, from, to, end) <- steps do
        if !store.isOpen(name) then store.begin(name)
        val transfer = Try {
          store.write(name, from, store.read(name, from).get - 1)
          store.write(name, to, store.read(name, to).get + 1)
        }
        if transfer.isSuccess && end == 0 then store.commit(name)
        if transfer.isSuccess && end == 1 then store.abort(name)
      assertEquals(List("a", "b", "c").flatMap(store.committed).sum, 30)
    }
