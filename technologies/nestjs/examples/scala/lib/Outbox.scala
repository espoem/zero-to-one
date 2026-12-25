package nesttrack

enum RowState:
  case Waiting, Leased, Done

/** One message in the outbox table. The token grows with each claim, and only
  * the owner of the newest token may write the result.
  */
final case class OutboxRow(
    state: RowState = RowState.Waiting,
    token: Int = 0,
    leaseEnds: Int = 0
):
  /** A relay takes the message for a while, if nobody else has it. */
  def claim(now: Int, lease: Int): Option[OutboxRow] =
    val free = state match
      case RowState.Waiting => true
      case RowState.Leased  => leaseEnds <= now
      case RowState.Done    => false
    Option.when(free)(OutboxRow(RowState.Leased, token + 1, now + lease))

  /** A relay reports the result. Reports of an old claim change nothing. */
  def settle(claimed: Int, delivered: Boolean): OutboxRow =
    if state != RowState.Leased || token != claimed then this
    else copy(state = if delivered then RowState.Done else RowState.Waiting)

/** The inbox holds the IDs of all messages that the consumer has processed. */
final case class Consumer(inbox: Set[Int] = Set.empty, effects: Int = 0):
  /** The inbox entry and the effect are written in one transaction. */
  def consume(id: Int): Consumer =
    if inbox(id) then this else Consumer(inbox + id, effects + 1)
