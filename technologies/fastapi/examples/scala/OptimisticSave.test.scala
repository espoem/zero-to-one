package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import java.util.concurrent.atomic.AtomicReference
import scala.concurrent.duration.*
import scala.concurrent.{Await, Future}

import OptimisticSave.{Row, Store, change, save}

class OptimisticSaveSuite extends ScalaCheckSuite:
  import scala.concurrent.ExecutionContext.Implicits.global

  private class MemoryStore extends Store[List[String]]:
    private val row = AtomicReference(Row(1, List.empty[String]))
    def read(): Row[List[String]] = row.get
    def write(
        seen: Row[List[String]],
        value: List[String]
    ): Option[Row[List[String]]] =
      val stored = row.get
      save(stored, seen, value).filter(row.compareAndSet(stored, _))

  property("every confirmed change is in the final value exactly once"):
    forAll(Gen.choose(1, 8), Gen.choose(1, 3)): (clients, attempts) =>
      val store = MemoryStore()
      val names = (0 until clients).map(i => s"c$i").toList
      val work = Future.traverse(names): name =>
        Future(change(store, attempts)(name :: _).map(_ => name))
      val confirmed = Await.result(work, 10.seconds).flatten
      assertEquals(store.read().value.sorted, confirmed)
      assertEquals(store.read().version, 1 + confirmed.size)
      assert(confirmed.size >= clients.min(attempts))

  test("a change that was based on an old version is refused"):
    val first = Row(1, "draft")
    val second = save(first, first, "by Eva")
    assertEquals(second, Some(Row(2, "by Eva")))
    assertEquals(save(second.get, first, "by Adam"), None)
