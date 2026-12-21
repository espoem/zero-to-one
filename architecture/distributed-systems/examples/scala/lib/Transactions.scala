package distsys

import scala.collection.mutable

enum ParticipantState:
  case INIT, PREPARED, COMMITTED, ABORTED

/** Participant in two-phase commit. */
final class TwoPhaseParticipant:
  var state: ParticipantState = ParticipantState.INIT
  var heldLock: Option[String] = None

  def prepare(resource: String, canCommit: Boolean = true): Boolean =
    if !canCommit then
      state = ParticipantState.ABORTED
      false
    else
      heldLock = Some(resource)
      state = ParticipantState.PREPARED
      true

  def commit(): Unit =
    if state != ParticipantState.PREPARED then
      throw new IllegalStateException("Cannot commit un-prepared participant")
    state = ParticipantState.COMMITTED
    heldLock = None

  def abort(): Unit =
    state = ParticipantState.ABORTED
    heldLock = None

final case class SagaStep[T](
    name: String,
    forward: T => Boolean,
    compensate: T => Unit
)

final case class SagaResult(success: Boolean, rolledBack: Boolean)

/** Saga orchestrator executing forward steps and compensating in reverse on failure.
  */
final class SagaOrchestrator[T]:
  private val executedSteps = mutable.ArrayBuffer.empty[SagaStep[T]]

  def execute(state: T, steps: Seq[SagaStep[T]]): SagaResult =
    var failed = false
    val it = steps.iterator
    while it.hasNext && !failed do
      val step = it.next()
      if step.forward(state) then executedSteps += step
      else failed = true
    if failed then
      while executedSteps.nonEmpty do
        val compStep = executedSteps.remove(executedSteps.length - 1)
        compStep.compensate(state)
      SagaResult(success = false, rolledBack = true)
    else SagaResult(success = true, rolledBack = false)
