package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class OutboxSuite extends ScalaCheckSuite:
  private enum Accident:
    case CrashBefore, CrashAfter, Refused

  private val plans =
    Gen.listOf(Gen.listOf(Gen.oneOf(Accident.values.toSeq)))

  property("with any accidents, each message has exactly one effect"):
    forAll(plans) { all =>
      val end = all.zipWithIndex.foldLeft(Consumer()) {
        case (before, (plan, id)) =>
          val (row, now, consumer) =
            plan.foldLeft((OutboxRow(), 0, before)) {
              case ((row, now, consumer), accident) =>
                val mine = row.claim(now, 3).get
                accident match
                  case Accident.CrashBefore => (mine, now + 3, consumer)
                  case Accident.CrashAfter  =>
                    (mine, now + 3, consumer.consume(id))
                  case Accident.Refused =>
                    (mine.settle(mine.token, false), now, consumer)
            }
          val last = row.claim(now, 3).get
          assertEquals(last.settle(last.token, true).state, RowState.Done)
          consumer.consume(id)
      }
      assertEquals(end.effects, all.size)
    }

  test("a late report changes nothing"):
    val first = OutboxRow().claim(0, 3).get
    assertEquals(first.claim(2, 3), None)
    val second = first.claim(3, 3).get
    assertEquals(second.settle(first.token, false), second)
