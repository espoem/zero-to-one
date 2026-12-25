package nesttrack

import scala.collection.immutable.VectorMap

object CreationOrder:
  /** Returns the classes so that each one comes after everything it needs. */
  def of(dependencies: VectorMap[String, List[String]]): Vector[String] =
    def create(
        created: Vector[String],
        path: List[String],
        name: String
    ): Vector[String] =
      def way(names: List[String]) = (name :: names).reverse.mkString(" -> ")
      if created.contains(name) then created
      else if path.contains(name) then
        val circle = path.takeWhile(_ != name) :+ name
        throw IllegalArgumentException(s"circular: ${way(circle)}")
      else
        val needs = dependencies.getOrElse(
          name,
          throw IllegalArgumentException(s"unknown: ${way(path)}")
        )
        needs.foldLeft(created)(create(_, name :: path, _)) :+ name

    dependencies.keys.foldLeft(Vector.empty[String])(create(_, Nil, _))
