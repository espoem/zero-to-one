package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TransactionsTest extends ScalaCheckSuite:

  private enum Action:
    case Prepare(canCommit: Boolean)
    case Commit
    case Abort

  test("2PC commits across participants when all vote yes") {
    val p1 = TwoPhaseParticipant()
    val p2 = TwoPhaseParticipant()
    val v1 = p1.prepare("account_A", true)
    val v2 = p2.prepare("account_B", true)
    assert(v1 && v2)
    assertEquals(p1.state, ParticipantState.PREPARED)
    assertEquals(p2.state, ParticipantState.PREPARED)
    assertEquals(p1.heldLock, Some("account_A"))
    assertEquals(p2.heldLock, Some("account_B"))

    p1.commit()
    p2.commit()
    assertEquals(p1.state, ParticipantState.COMMITTED)
    assertEquals(p2.state, ParticipantState.COMMITTED)
    assertEquals(p1.heldLock, None)
    assertEquals(p2.heldLock, None)
  }

  test(
    "2PC blocks participants with locks held if coordinator crashes during PREPARED"
  ) {
    val p1 = TwoPhaseParticipant()
    val p2 = TwoPhaseParticipant()
    p1.prepare("row_100", true)
    p2.prepare("row_200", true)
    assertEquals(p1.state, ParticipantState.PREPARED)
    assertEquals(p2.state, ParticipantState.PREPARED)
    assertEquals(p1.heldLock, Some("row_100"))
    assertEquals(p2.heldLock, Some("row_200"))
  }

  test("2PC edge cases: abort, invalid commit, lock release and re-prepare") {
    val p = TwoPhaseParticipant()
    intercept[IllegalStateException] {
      p.commit()
    }
    assertEquals(p.state, ParticipantState.INIT)
    assertEquals(p.heldLock, None)

    assertEquals(p.prepare("r1", canCommit = false), false)
    assertEquals(p.state, ParticipantState.ABORTED)
    assertEquals(p.heldLock, None)
    intercept[IllegalStateException] {
      p.commit()
    }
    p.abort()
    assertEquals(p.state, ParticipantState.ABORTED)

    assertEquals(p.prepare("r2", canCommit = true), true)
    assertEquals(p.state, ParticipantState.PREPARED)
    assertEquals(p.heldLock, Some("r2"))
    p.abort()
    assertEquals(p.state, ParticipantState.ABORTED)
    assertEquals(p.heldLock, None)

    assertEquals(p.prepare("r3", canCommit = true), true)
    p.commit()
    assertEquals(p.state, ParticipantState.COMMITTED)
    assertEquals(p.heldLock, None)
    intercept[IllegalStateException] {
      p.commit()
    }
    // abort() is unconditional in the baseline and releases any lock.
    val committed = TwoPhaseParticipant()
    committed.prepare("r4", true)
    committed.commit()
    committed.abort()
    assertEquals(committed.state, ParticipantState.ABORTED)
    assertEquals(committed.heldLock, None)
  }

  property(
    "TwoPhaseParticipant transition sequence matches an independent state machine"
  ) {
    val genAction = Gen.oneOf(
      Gen.oneOf(true, false).map(Action.Prepare(_)),
      Gen.const(Action.Commit),
      Gen.const(Action.Abort)
    )
    forAll(Gen.listOf(genAction)) { actions =>
      val p = TwoPhaseParticipant()
      var modelState = ParticipantState.INIT
      var modelLock: Option[String] = None
      var step = 0
      for action <- actions do
        step += 1
        action match
          case Action.Prepare(canCommit) =>
            val resource = s"res$step"
            val result = p.prepare(resource, canCommit)
            if canCommit then
              assertEquals(result, true)
              modelState = ParticipantState.PREPARED
              modelLock = Some(resource)
            else
              assertEquals(result, false)
              modelState = ParticipantState.ABORTED
              // prepare(false) aborts without releasing a previously held lock

          case Action.Commit =>
            if modelState == ParticipantState.PREPARED then
              p.commit()
              modelState = ParticipantState.COMMITTED
              modelLock = None
            else
              val threw =
                try
                  p.commit()
                  false
                catch case _: IllegalStateException => true
              assert(threw, s"commit should fail in state $modelState")
          case Action.Abort =>
            p.abort()
            modelState = ParticipantState.ABORTED
            modelLock = None
        assertEquals(p.state, modelState, s"after action $step")
        assertEquals(p.heldLock, modelLock, s"after action $step")
    }
  }

  test(
    "Saga rolls back committed steps in reverse order when a later step fails"
  ) {
    val context = scala.collection.mutable.ArrayBuffer.empty[String]
    val steps = Seq(
      SagaStep[scala.collection.mutable.ArrayBuffer[String]](
        "CreateOrder",
        ctx => { ctx += "create"; true },
        ctx => { ctx -= "create" }
      ),
      SagaStep[scala.collection.mutable.ArrayBuffer[String]](
        "ChargePayment",
        ctx => { ctx += "charge"; true },
        ctx => { ctx -= "charge" }
      ),
      SagaStep[scala.collection.mutable.ArrayBuffer[String]](
        "ReserveInventory",
        ctx => false,
        ctx => { ctx -= "reserve" }
      )
    )
    val saga = SagaOrchestrator[scala.collection.mutable.ArrayBuffer[String]]()
    val res = saga.execute(context, steps)
    assertEquals(res, SagaResult(success = false, rolledBack = true))
    assertEquals(context.toSeq, Seq.empty)
  }

  test(
    "Saga edge cases: all succeed, first fails, empty steps, compensation order, persistence"
  ) {
    val order = scala.collection.mutable.ArrayBuffer.empty[String]
    val steps = Seq(
      SagaStep[Int](
        "a",
        _ => { order += "fwd:a"; true },
        _ => order += "comp:a"
      ),
      SagaStep[Int](
        "b",
        _ => { order += "fwd:b"; true },
        _ => order += "comp:b"
      ),
      SagaStep[Int](
        "c",
        _ => { order += "fwd:c"; false },
        _ => order += "comp:c"
      )
    )
    val saga = SagaOrchestrator[Int]()
    val failed = saga.execute(0, steps)
    assertEquals(failed, SagaResult(success = false, rolledBack = true))
    assertEquals(
      order.toSeq,
      Seq("fwd:a", "fwd:b", "fwd:c", "comp:b", "comp:a")
    )

    val firstFail = SagaOrchestrator[Int]()
    val failLog = scala.collection.mutable.ArrayBuffer.empty[String]
    val firstFailRes = firstFail.execute(
      0,
      Seq(
        SagaStep[Int](
          "fail",
          _ => { failLog += "fwd"; false },
          _ => failLog += "comp"
        )
      )
    )
    assertEquals(firstFailRes, SagaResult(success = false, rolledBack = true))
    assertEquals(failLog.toSeq, Seq("fwd"))

    val empty = SagaOrchestrator[Int]()
    assertEquals(
      empty.execute(0, Seq.empty),
      SagaResult(success = true, rolledBack = false)
    )

    // Baseline keeps executed steps across execute() calls; a later failure compensates them too.
    val persistent = SagaOrchestrator[Unit]()
    var value = 0
    val pLog = scala.collection.mutable.ArrayBuffer.empty[String]
    val pSteps = Seq(
      SagaStep[Unit](
        "a",
        _ => { value += 1; pLog += "fwd:a"; true },
        _ => { value -= 1; pLog += "comp:a" }
      ),
      SagaStep[Unit](
        "b",
        _ => { value += 10; pLog += "fwd:b"; true },
        _ => { value -= 10; pLog += "comp:b" }
      )
    )
    assertEquals(
      persistent.execute((), pSteps),
      SagaResult(success = true, rolledBack = false)
    )
    assertEquals(value, 11)
    assertEquals(pLog.toSeq, Seq("fwd:a", "fwd:b"))
    val res2 = persistent.execute(
      (),
      Seq(
        SagaStep[Unit](
          "c",
          _ => { pLog += "fwd:c"; false },
          _ => pLog += "comp:c"
        )
      )
    )
    assertEquals(res2, SagaResult(success = false, rolledBack = true))
    assertEquals(value, 0)
    assertEquals(
      pLog.toSeq,
      Seq("fwd:a", "fwd:b", "fwd:c", "comp:b", "comp:a")
    )
  }

  property("Saga execution matches a naive forward/compensation oracle") {
    val genStep = for
      success <- Gen.oneOf(true, false)
      delta <- Gen.choose(1, 5)
    yield (success, delta)
    val genSteps = Gen.choose(0, 8).flatMap(k => Gen.listOfN(k, genStep))
    forAll(genSteps) { rawSteps =>
      var state = 0
      val forwardLog = scala.collection.mutable.ArrayBuffer.empty[String]
      val compLog = scala.collection.mutable.ArrayBuffer.empty[String]
      val steps = rawSteps.zipWithIndex.map { case ((success, delta), i) =>
        SagaStep[Unit](
          s"s$i",
          _ => {
            forwardLog += s"s$i"
            if success then
              state += delta
              true
            else false
          },
          _ => {
            compLog += s"s$i"
            state -= delta
          }
        )
      }
      val saga = SagaOrchestrator[Unit]()
      val result = saga.execute((), steps)
      val failIdx = rawSteps.indexWhere(!_._1)
      val expectedForward =
        if failIdx < 0 then rawSteps.indices.map(i => s"s$i")
        else (0 to failIdx).map(i => s"s$i")
      val expectedComp =
        if failIdx < 0 then Seq.empty
        else (0 until failIdx).reverse.map(i => s"s$i")
      val expectedState =
        if failIdx < 0 then rawSteps.map(_._2).sum
        else 0
      assertEquals(forwardLog.toSeq, expectedForward.toSeq)
      assertEquals(compLog.toSeq, expectedComp)
      assertEquals(
        result,
        SagaResult(success = failIdx < 0, rolledBack = failIdx >= 0)
      )
      assertEquals(state, expectedState)
    }
  }
