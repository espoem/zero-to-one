package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class GuardedCacheSuite extends ScalaCheckSuite:
  private enum Action:
    case Look, Store, Fail, Change

  test("a load that began before a change does not store the old value"):
    val (loading, _) = Slot().look
    assertEquals(loading.invalidate.store(loading.version, Some(1)).value, None)

  property("after a change, the cache never shows an older value"):
    forAll(Gen.listOf(Gen.oneOf(Action.values.toSeq))) { actions =>
      val _ = actions.foldLeft((Slot(), 1, List.empty[(Int, Int)])) {
        case ((slot, database, loads), action) =>
          val next = action match
            case Action.Look =>
              val (looked, answer) = slot.look
              val started =
                if answer == CacheAnswer.Load
                then List(looked.version -> database)
                else Nil
              (looked, database, loads ++ started)
            case Action.Change => (slot.invalidate, database + 1, loads)
            case _             =>
              loads match
                case (version, value) :: rest =>
                  val loaded = Option.when(action == Action.Store)(value)
                  (slot.store(version, loaded), database, rest)
                case Nil => (slot, database, loads)
          assert(next._1.value.forall(_ == next._2))
          assert(next._3.count(_._1 == next._1.version) <= 1)
          next
      }
    }
