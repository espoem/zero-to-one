package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class TransactionStoreSuite extends ScalaCheckSuite:
  import Command.{IncrBy, Set}
  import Condition.*

  private def storeWith(entries: (String, String)*): TransactionStore =
    val store = TransactionStore()
    entries.foreach((key, value) => store.run(Set(key, value)))
    store

  test("a failed command does not undo the others"):
    val store = storeWith("name" -> "Ada")
    val replies = Transaction(store)
      .exec(Seq(IncrBy("a", 1), IncrBy("name", 1), IncrBy("b", 1)))
    val failure = Left("ERR value is not an integer")
    assertEquals(replies, Some(Seq(Right("1"), failure, Right("1"))))
    assertEquals(store.get("a"), Some("1"))

  test("a change of a watched key cancels the whole transaction"):
    val store = storeWith("stock" -> "1")
    val (first, second) = (Transaction(store), Transaction(store))
    first.watch("stock")
    second.watch("stock")
    assertEquals(first.exec(Seq(IncrBy("stock", -1))), Some(Seq(Right("0"))))
    assertEquals(
      second.exec(Seq(IncrBy("stock", -1), Set("order", "2"))),
      None
    )
    assertEquals(store.get("stock"), Some("0"))
    assertEquals(store.get("order"), None)

  test("IFEQ does not see a change that was undone, WATCH does"):
    val store = storeWith("state" -> "open")
    val (watching, comparing) = (Transaction(store), Transaction(store))
    watching.watch("state")
    store.run(Set("state", "closed"))
    store.run(Set("state", "open"))
    assertEquals(watching.exec(Seq(Set("seen", "w"))), None)
    assertEquals(
      comparing.exec(Seq(Set("seen", "c")), IfEq("state", "open")),
      Some(Seq(Right("OK")))
    )

  test("all conditions have to hold"):
    val store = storeWith("a" -> "1")
    def runs(conditions: Condition*): Boolean =
      Transaction(store).exec(Seq(IncrBy("n", 1)), conditions*).isDefined
    assert(runs(Xx("a"), Nx("b")))
    assert(!runs(Xx("a"), Nx("a")))
    assert(runs(IfNe("b", "1")), "a missing key is different")
    assert(!runs(IfEq("b", "")))

  property("transfers with WATCH in any order lose no money"):
    forAll(Gen.listOf(Gen.zip(Gen.choose(0, 2), Gen.oneOf("read", "write")))):
      steps =>
        val store = storeWith("a" -> "5", "b" -> "5")
        def balance(key: String): Int = store.get(key).fold(0)(_.toInt)
        val seen = mutable.HashMap.empty[Int, (Transaction, Int, Int)]
        steps.foreach: (client, kind) =>
          if kind == "read" then
            val transaction = Transaction(store)
            transaction.watch("a")
            transaction.watch("b")
            seen(client) = (transaction, balance("a"), balance("b"))
          else
            seen
              .remove(client)
              .filter(_._2 > 0)
              .foreach: (transaction, a, b) =>
                transaction.exec(
                  Seq(Set("a", s"${a - 1}"), Set("b", s"${b + 1}"))
                )
          assertEquals(balance("a") + balance("b"), 10)
          assert(balance("a") >= 0)
