package backstagetrack

/** One line of the graph: a provider or an entity has put the target into the catalog. */
final case class Edge(source: String, target: String)

object PruneOnDelete:

  @annotation.tailrec
  private def reachable(edges: Set[Edge], found: Set[String]): Set[String] =
    val next = found ++ edges.collect { case Edge(source, target) if found(source) => target }
    if next == found then found else reachable(edges, next)

  /** The entities without another way from a provider. */
  def pruneOnDelete(edges: Set[Edge], provider: String, removed: String): Set[String] =
    val edge = Edge(provider, removed)
    if !edges(edge) then Set.empty
    else
      val rest = edges - edge
      val roots = rest.collect {
        case Edge(source, target) if source.startsWith("provider:") => target
      }
      reachable(rest, Set(removed)) -- reachable(rest, roots)
