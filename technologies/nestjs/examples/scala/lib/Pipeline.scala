package nesttrack

import scala.util.{Failure, Try}

/** `interceptors` wrap the rest: without a call of the second argument, the
  * handler does not run. `filters` go from the route to the whole application,
  * and only the first one that fits gets the error.
  */
final case class Pipeline[C, R](
    guards: List[C => Boolean],
    interceptors: List[(C, () => R) => R],
    handler: C => R,
    filters: List[PartialFunction[Throwable, R]]
):
  /** Sends one request through guards, interceptors and handler. */
  def run(context: C): Try[R] =
    val wrapped = interceptors.foldRight(() => handler(context)) {
      (interceptor, next) => () => interceptor(context, next)
    }
    Try {
      if guards.forall(_(context)) then wrapped() else throw Forbidden()
    }.recoverWith { case error =>
      filters.find(_.isDefinedAt(error)) match
        case Some(filter) => Try(filter(error))
        case None         => Failure(error)
    }

final class Forbidden extends RuntimeException
