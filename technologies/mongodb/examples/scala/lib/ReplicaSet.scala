package mongotrack

import scala.math.Ordering.Implicits.infixOrderingOps

/** One server. Its log holds the term of each write; index and term together
  * identify a write.
  */
final case class Member(
    term: Int = 0,
    primary: Boolean = false,
    log: Vector[Int] = Vector.empty
):
  /** The larger position belongs to the newer log. */
  def position: (Int, Int) = (log.lastOption.getOrElse(0), log.size)

  /** A higher term ends the time of an old primary. */
  def adopt(newTerm: Int): Member =
    if newTerm > term then copy(term = newTerm, primary = false) else this

/** Elections, copying of the log, and the point up to which writes are safe. */
final class ReplicaSet(size: Int):
  private var members = Vector.fill(size)(Member())

  def member(id: Int): Member = members(id)

  /** The candidate asks the members that it can reach. It needs more than half
    * of all votes.
    */
  def elect(candidate: Int, reachable: Set[Int]): Boolean =
    val asking = members(candidate)
    val term = asking.term + 1
    val voters = reachable.filter(id =>
      members(id).term < term && members(id).position <= asking.position
    )
    // invariant: a member votes at most once in a term, because it remembers the term
    (voters + candidate).foreach(change(_)(_.adopt(term)))
    val won = isMajority(voters.size + 1)
    change(candidate)(_.copy(primary = won))
    won

  /** The primary adds a write to its log. Another member refuses. */
  def write(id: Int): Boolean =
    val primary = members(id).primary
    if primary then
      change(id)(member => member.copy(log = member.log :+ member.term))
    primary

  /** Copies the log of a member that is further. Returns the number of own
    * writes that are undone.
    */
  def sync(id: Int, source: Int): Int =
    val newest = members(id).term.max(members(source).term)
    List(id, source).foreach(change(_)(_.adopt(newest)))
    val (own, other) = (members(id), members(source))
    if own.primary || other.position <= own.position then 0
    else
      change(id)(_.copy(log = other.log))
      val same = own.log.zip(other.log).takeWhile(_ == _).size
      own.log.size - same

  /** The number of writes that the primary may confirm: no later election can
    * undo them.
    */
  def confirmed(id: Int): Int =
    val Member(term, primary, log) = members(id)
    // A write of an earlier term becomes safe together with the first write of the own term.
    val followers = members.filter(_.term == term)
    def safe(index: Int) = isMajority(
      followers.count(_.log.lift(index).contains(term))
    )
    if primary then log.indices.findLast(safe).fold(0)(_ + 1) else 0

  private def isMajority(count: Int) = count * 2 > size

  private def change(id: Int)(update: Member => Member): Unit =
    members = members.updated(id, update(members(id)))
