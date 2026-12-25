package mongotrack

/** An empty name means every database or every collection. */
final case class Privilege(
    db: String,
    collection: String,
    actions: Set[String]
):
  def covers(action: String, inDb: String, inCollection: String): Boolean =
    Set("", inDb)(db) && Set("", inCollection)(collection) && actions(action)

final case class Role(
    privileges: List[Privilege],
    inherits: Set[String] = Set.empty
)

/** One role that allows the action is enough. No role can take a right away. */
@annotation.tailrec
def allowed(
    roles: Map[String, Role],
    granted: Set[String],
    action: String,
    db: String,
    collection: String
): Boolean =
  val reached = granted ++ granted.flatMap(roles.get).flatMap(_.inherits)
  if reached == granted then
    granted
      .flatMap(roles.get)
      .exists(_.privileges.exists(_.covers(action, db, collection)))
  else allowed(roles, reached, action, db, collection)
