package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ShutdownSuite extends ScalaCheckSuite:
  private val events = Gen.listOf(Gen.oneOf(ServerEvent.values.toSeq))

  property("no order of events takes the database away from a request"):
    forAll(events) { all =>
      all.scanLeft(ServerState())(_.next(_)).foreach { state =>
        assert(state.database || (state.active == 0 && !state.listening))
      }
    }

  property("after signal, delay and the last request everything is closed"):
    forAll(events) { all =>
      val busy = all.foldLeft(ServerState())(_.next(_))
      val end = List(ServerEvent.Signal, ServerEvent.DelayOver) ++
        List.fill(busy.active)(ServerEvent.RequestEnds)
      assertEquals(
        end.foldLeft(busy)(_.next(_)),
        ServerState(false, false, 0, false)
      )
    }
