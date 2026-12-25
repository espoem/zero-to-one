package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class DrainGateSuite extends ScalaCheckSuite:
  property(
    "the gate closes exactly when it has to stop and nothing is running"
  ):
    forAll(Gen.listOf(Gen.oneOf("enter", "leave", "stop"))): steps =>
      steps.foldLeft((DrainGate(), 0, false)):
        case ((gate, running, stopped), step) =>
          val after = step match
            case "enter" =>
              assertEquals(gate.enter.isEmpty, stopped)
              gate.enter.fold((gate, running, stopped))(
                (_, running + 1, stopped)
              )
            case "leave" if running > 0 => (gate.leave, running - 1, stopped)
            case "stop"                 => (gate.stop, running, true)
            case _                      => (gate, running, stopped)
          assertEquals(after(0).active, after(1))
          assertEquals(
            after(0).state == GateState.Closed,
            after(2) && after(1) == 0
          )
          after
      ()
