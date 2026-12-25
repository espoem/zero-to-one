package nesttrack

/** How long an object lives, from the longest life to the shortest. */
enum Lifetime:
  case Shared, PerGroup, PerRequest

final case class Definition(
    needs: List[String],
    declared: Option[Lifetime] = None
)

object Lifetimes:
  /** Without a declared lifetime, a class takes the shortest of its needs. */
  def of(definitions: Map[String, Definition]): Map[String, Lifetime] =
    val users = definitions.toList
      .flatMap((name, d) => d.needs.map(_ -> name))
      .groupMap(_._1)(_._2)

    @annotation.tailrec
    def spread(
        result: Map[String, Lifetime],
        changed: List[String]
    ): Map[String, Lifetime] =
      changed match
        case Nil          => result
        case name :: rest =>
          val lifetime = result(name)
          val shortened = users.getOrElse(name, Nil).distinct.filter { user =>
            definitions(user).declared.isEmpty &&
            result(user).ordinal < lifetime.ordinal
          }
          spread(result ++ shortened.map(_ -> lifetime), shortened ++ rest)

    val start = definitions.map { (name, d) =>
      name -> d.declared.getOrElse(Lifetime.Shared)
    }
    spread(start, definitions.filter(_._2.declared.isDefined).keys.toList)
