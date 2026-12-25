package fastapitrack

import scala.collection.mutable
import scala.util.{Try, Using}

object DependencyScope:

  /** Something that must be closed, together with the value that others use. */
  trait Resource extends AutoCloseable:
    def value: String

  /** Says which other values it needs and how to open the resource from them.
    */
  final case class Provider(
      needs: List[String],
      open: List[String] => Resource
  )

  /** Opens the wanted resources with everything they need, calls `use`, and
    * closes them in reverse order. Each resource is opened once. The needs must
    * not form a circle.
    */
  def withDependencies[T](
      providers: Map[String, Provider],
      wanted: List[String]
  )(use: List[String] => T): Try[T] =
    Using.Manager { opened =>
      val cache = mutable.Map.empty[String, String]
      def solve(name: String): String = cache.get(name) match
        case Some(value) => value
        case None        =>
          val provider = providers(name)
          val resource = opened(provider.open(provider.needs.map(solve)))
          cache(name) = resource.value
          resource.value
      use(wanted.map(solve))
    }
