package mongotrack

final case class Server(version: Int, running: Boolean = true):
  /** A version understands its own data format and the one before it. */
  def supports(format: Int): Boolean =
    format == version || format == version - 1

/** A new version for a replica set, one member after the other. `format` is the
  * featureCompatibilityVersion. A step that is not safe gives None.
  */
final case class RollingUpgrade(members: Vector[Server], format: Int):

  /** Refuses if fewer than half of the members would remain. */
  def stop(id: Int): Option[RollingUpgrade] =
    val next = members.updated(id, members(id).copy(running = false))
    Option.when(next.count(_.running) * 2 > members.size)(copy(members = next))

  /** Starts a stopped member with a version that understands the data format.
    */
  def start(id: Int, version: Int): Option[RollingUpgrade] =
    val server = Server(version)
    Option.when(!members(id).running && server.supports(format)):
      copy(members = members.updated(id, server))

  /** Every member must understand the new format, also one that is stopped now.
    */
  def withFormat(next: Int): Option[RollingUpgrade] =
    Option.when(members.forall(_.supports(next)))(copy(format = next))

object RollingUpgrade:
  def of(size: Int, version: Int): RollingUpgrade =
    RollingUpgrade(Vector.fill(size)(Server(version)), version)
