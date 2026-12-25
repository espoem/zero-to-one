package fastapitrack

/** The parts of a path. A part in braces, like `{id}`, fits any text. */
type Pattern = List[String]

sealed trait RouteNode
final case class Route(method: String, path: Pattern) extends RouteNode
final case class Router(prefix: Pattern, children: List[RouteNode])
    extends RouteNode

/** `status` is 200, or 405 if the path fits and the method does not. */
final case class Found(route: Route, status: Int)

object RouteTree:
  private def fits(pattern: Pattern, path: Pattern): Boolean =
    pattern.size <= path.size && pattern.lazyZip(path).forall {
      (part, given_) =>
        part == given_ || part.startsWith("{")
    }

  /** Finds the first route that fits, in the order of the code. */
  def find(node: RouteNode, method: String, path: Pattern): Option[Found] =
    node match
      case route @ Route(own, pattern) =>
        Option.when(pattern.size == path.size && fits(pattern, path))(
          Found(route, if own == method then 200 else 405)
        )
      case Router(prefix, children) if fits(prefix, path) =>
        val rest = path.drop(prefix.size)
        val found = children.to(LazyList).flatMap(find(_, method, rest))
        found.find(_.status == 200).orElse(found.headOption)
      case _ => None
