package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*
import scala.collection.mutable

class KeyedRetrySuite extends ScalaCheckSuite:
  private def event(key: String, sequence: Int): KeyedEvent =
    KeyedEvent(key, sequence)

  private enum StepKind:
    case Receive, Retry, Resume, Skip

  private final case class Step(kind: StepKind, key: String, succeeds: Boolean)

  test("later events of a failed key wait, other keys pass") {
    val retry = new KeyedRetry(3)
    assertEquals(retry.admit(event("a", 1)), true)
    retry.failed(event("a", 1))
    assertEquals(retry.admit(event("a", 2)), false)
    assertEquals(retry.admit(event("b", 1)), true)
    assertEquals(retry.due("a"), Some(event("a", 1)))
    retry.retried("a", true)
    assertEquals(retry.due("a"), Some(event("a", 2)))
    retry.retried("a", true)
    assertEquals(retry.admit(event("a", 3)), true, "the key is free again")
  }

  test("after the last attempt the key stops until a person skips the event") {
    val retry = new KeyedRetry(2)
    retry.failed(event("a", 1))
    val _ = retry.admit(event("a", 2))
    retry.retried("a", false)
    assertEquals(retry.due("a"), None)
    assertEquals(retry.waitingFor("a"), 2)
    assertEquals(retry.skip("a"), Some(event("a", 1)))
    assertEquals(retry.due("a"), Some(event("a", 2)))
  }

  test("after a repair the stopped event is tried again before later ones") {
    val retry = new KeyedRetry(1)
    retry.failed(event("a", 1))
    val _ = retry.admit(event("a", 2))
    assertEquals(retry.due("a"), None)
    retry.resume("a")
    assertEquals(retry.due("a"), Some(event("a", 1)))
  }

  property("every key keeps its order and no event is lost, whatever fails") {
    val keyGen = Gen.oneOf("a", "b")
    val stepGen = Gen.oneOf(
      for
        key <- keyGen
        succeeds <- Gen.oneOf(true, false)
      yield Step(StepKind.Receive, key, succeeds),
      for
        key <- keyGen
        succeeds <- Gen.oneOf(true, false)
      yield Step(StepKind.Retry, key, succeeds),
      keyGen.map(key => Step(StepKind.Resume, key, true)),
      keyGen.map(key => Step(StepKind.Skip, key, true))
    )
    val stepsGen = Gen.choose(0, 60).flatMap(n => Gen.listOfN(n, stepGen))
    forAll(stepsGen) { steps =>
      val retry = new KeyedRetry(3)
      val received = mutable.Map("a" -> 0, "b" -> 0)
      // Everything that left the retry, in the order in which it left: handled or given up.
      val left = mutable.Map(
        "a" -> mutable.ArrayBuffer.empty[Int],
        "b" -> mutable.ArrayBuffer.empty[Int]
      )
      steps.foreach { step =>
        step.kind match
          case StepKind.Receive =>
            received(step.key) = received(step.key) + 1
            val next = event(step.key, received(step.key))
            if retry.admit(next) then
              if step.succeeds then left(step.key).append(next.sequence)
              else retry.failed(next)
          case StepKind.Retry =>
            retry.due(step.key).foreach { due =>
              if step.succeeds then left(step.key).append(due.sequence)
              retry.retried(step.key, step.succeeds)
            }
          case StepKind.Resume => retry.resume(step.key)
          case StepKind.Skip   =>
            retry.skip(step.key).foreach { skipped =>
              left(step.key).append(skipped.sequence)
            }
      }
      List("a", "b").foreach { key =>
        val expected = (1 to left(key).length).toList
        assertEquals(left(key).toList, expected)
        assertEquals(left(key).length + retry.waitingFor(key), received(key))
      }
      true
    }
  }
