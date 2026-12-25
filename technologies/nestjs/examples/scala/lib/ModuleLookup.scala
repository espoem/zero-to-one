package nesttrack

/** `exports` holds tokens of own providers and names of imported modules that
  * are passed on.
  */
final case class ModuleShape(
    provides: List[String],
    exports: List[String],
    imports: List[String]
)

object ModuleLookup:
  /** Returns the module whose provider `start` receives for `token`. */
  def findOwner(
      modules: Map[String, ModuleShape],
      start: String,
      token: String
  ): Option[String] =
    @annotation.tailrec
    def search(waiting: List[String], seen: Set[String]): Option[String] =
      waiting match
        case Nil                        => None
        case name :: rest if seen(name) => search(rest, seen)
        case name :: rest               =>
          val module = modules(name)
          if module.provides.contains(token) && module.exports.contains(token)
          then Some(name)
          else
            // Behind the first step, only modules that are passed on are visible.
            val passedOn = module.imports.filter(module.exports.contains)
            search(passedOn ++ rest, seen + name)

    val own = modules(start)
    if own.provides.contains(token) then Some(start)
    else search(own.imports, Set.empty)
