package scalafp.lib

import fs2.{Pull, Stream}

object PullTake:
  def takeFirst[F[_], O](n: Int, s: Stream[F, O]): Stream[F, O] =
    def go(rem: Int, stream: Stream[F, O]): Pull[F, O, Unit] =
      if rem <= 0 then Pull.done
      else
        stream.pull.uncons.flatMap {
          case Some((chunk, tail)) =>
            if chunk.size <= rem then Pull.output(chunk) >> go(rem - chunk.size, tail)
            else Pull.output(chunk.take(rem)) >> Pull.done
          case None => Pull.done
        }
    go(n, s).stream
