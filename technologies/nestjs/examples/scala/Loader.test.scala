package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.concurrent.{Await, ExecutionContext, Future}
import scala.concurrent.duration.DurationInt

class LoaderSuite extends ScalaCheckSuite:
  private given ExecutionContext = ExecutionContext.parasitic
  private val key = Gen.choose(0, 9)

  property("all keys of one moment need one load"):
    forAll(Gen.nonEmptyListOf(key), Gen.listOf(key).map(_.toSet)) {
      (wanted, stored) =>
        var loads = List.empty[List[Int]]
        var ready = () => ()
        val loader = Loader[Int, String](
          keys =>
            loads = keys :: loads
            Future.successful(
              stored.intersect(keys.toSet).map(k => k -> s"row $k").toMap
            )
          ,
          run => ready = run
        )
        val rows = Future.sequence(wanted.map(loader.load))
        ready()
        assertEquals(
          Await.result(rows, 1.second),
          wanted.map(k => Option.when(stored(k))(s"row $k"))
        )
        assertEquals(loads, List(wanted.distinct))
    }

  test("an error reaches all callers"):
    var ready = () => ()
    val loader = Loader[Int, String](
      _ => Future.failed(RuntimeException("down")),
      run => ready = run
    )
    val rows = List(loader.load(1), loader.load(2))
    ready()
    assert(rows.forall(_.value.exists(_.isFailure)))
