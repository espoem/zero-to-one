package fastapitrack

enum GateState:
  case Open, Draining, Closed

/** Counts the work of a process, so that it can stop without cutting anything.
  */
final case class DrainGate(state: GateState = GateState.Open, active: Int = 0):

  /** New work begins. `None` means that the process is about to stop. */
  def enter: Option[DrainGate] =
    Option.when(state == GateState.Open)(copy(active = active + 1))

  /** Some work has ended. The last one closes a gate that is draining. */
  def leave: DrainGate =
    val last = state == GateState.Draining && active == 1
    DrainGate(if last then GateState.Closed else state, active - 1)

  /** The process has to stop. It closes at once if nothing is running. */
  def stop: DrainGate =
    if state != GateState.Open then this
    else
      copy(state = if active == 0 then GateState.Closed else GateState.Draining)
