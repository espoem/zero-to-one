package distsys

import scala.collection.mutable

enum OpType:
  case Read, Write

/** Operation in an execution history. */
final case class Operation(
    id: Int,
    opType: OpType,
    value: Int,
    inv: Int,
    res: Int
)

final case class StepResult(valid: Boolean, nextState: Int)

/** Single-register state model: initial value 0, write(x) sets x, read returns state.
  */
object RegisterModel:
  def step(state: Int, op: Operation): StepResult =
    op.opType match
      case OpType.Write => StepResult(valid = true, nextState = op.value)
      case OpType.Read =>
        StepResult(valid = state == op.value, nextState = state)

/** Wing-Gong (WGL) linearizability checker with memoization. */
def checkLinearizability(
    history: Seq[Operation],
    initialVal: Int = 0
): Boolean =
  val ops = history.sortBy(_.inv).toVector
  val memo = mutable.Set.empty[String]

  def search(remaining: Vector[Operation], currentState: Int): Boolean =
    if remaining.isEmpty then true
    else
      val key = remaining.map(_.id).mkString(",") + ":" + currentState
      if memo.contains(key) then false
      else
        val minRes = remaining.map(_.res).min
        var found = false
        var i = 0
        while i < remaining.length && !found do
          val candidate = remaining(i)
          if candidate.inv <= minRes then
            val step = RegisterModel.step(currentState, candidate)
            if step.valid then
              val nextRemaining = remaining.patch(i, Nil, 1)
              if search(nextRemaining, step.nextState) then found = true
          i += 1
        if !found then memo += key
        found

  search(ops, initialVal)
