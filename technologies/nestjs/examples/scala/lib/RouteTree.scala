package nesttrack

final case class RouteMatch(handler: String, params: Map[String, String])

/** A handler and the names of its own parameters: `/:id` and `/:room/times`
  * share a node.
  */
final case class Route(handler: String, names: List[String]):
  def matched(values: List[String]): RouteMatch =
    RouteMatch(handler, names.zip(values).toMap)

/** Finds the most specific route: a fixed word wins over `:name`, and `:name`
  * wins over `*`.
  */
final case class RouteTree(
    literals: Map[String, RouteTree] = Map.empty,
    parameter: Option[RouteTree] = None,
    wildcard: Option[Route] = None,
    route: Option[Route] = None
):
  def add(pattern: String, handler: String): RouteTree =
    insert(RouteTree.segments(pattern), handler, Nil)

  def find(path: String): Option[RouteMatch] =
    search(RouteTree.segments(path), Nil)

  private def insert(
      path: List[String],
      target: String,
      names: List[String]
  ): RouteTree =
    path match
      case Nil      => copy(route = Some(Route(target, names)))
      case "*" :: _ => copy(wildcard = Some(Route(target, names :+ "*")))
      case segment :: rest if segment.startsWith(":") =>
        val next = parameter.getOrElse(RouteTree())
        copy(parameter =
          Some(next.insert(rest, target, names :+ segment.drop(1)))
        )
      case segment :: rest =>
        val next = literals.getOrElse(segment, RouteTree())
        copy(literals =
          literals.updated(segment, next.insert(rest, target, names))
        )

  private def search(
      path: List[String],
      values: List[String]
  ): Option[RouteMatch] =
    path match
      case Nil             => route.map(_.matched(values))
      case segment :: rest =>
        literals
          .get(segment)
          .flatMap(_.search(rest, values))
          .orElse(parameter.flatMap(_.search(rest, values :+ segment)))
          .orElse(
            wildcard.map(_.matched(values :+ path.mkString("/")))
          )

object RouteTree:
  private def segments(path: String): List[String] =
    path.split('/').filter(_.nonEmpty).toList
