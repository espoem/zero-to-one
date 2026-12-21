package scalafp.lib

import cats.effect.{Deferred, IO, Outcome, Ref}
import java.util.concurrent.CancellationException

object SingleFlightCache:
  enum Entry:
    case Idle
    case InFlight(waiter: Deferred[IO, Either[Throwable, String]])
    case Ready(value: String)

  def getOrCompute(cache: Ref[IO, Entry], fetch: IO[String]): IO[String] =
    IO.uncancelable: poll =>
      Deferred[IO, Either[Throwable, String]].flatMap: fresh =>
        cache
          .modify:
            case s @ Entry.Ready(v)    => s -> IO.pure(v)
            case s @ Entry.InFlight(w) => s -> poll(w.get).rethrow
            case Entry.Idle =>
              Entry.InFlight(fresh) ->
                poll(fetch).guaranteeCase:
                  case Outcome.Succeeded(fa) =>
                    fa.flatMap(v => cache.set(Entry.Ready(v)) *> fresh.complete(Right(v)).void)
                  case Outcome.Errored(err) =>
                    cache.set(Entry.Idle) *> fresh.complete(Left(err)).void
                  case Outcome.Canceled() =>
                    cache.set(Entry.Idle) *>
                      fresh
                        .complete(
                          Left(new CancellationException("leader canceled"))
                        )
                        .void
          .flatten
