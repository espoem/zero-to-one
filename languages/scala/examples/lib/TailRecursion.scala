package scalafp.lib

import scala.annotation.tailrec

object TailRecOps:
  def factorial(n: Int): BigInt =
    @tailrec
    def loop(k: Int, acc: BigInt): BigInt =
      if k <= 1 then acc else loop(k - 1, acc * k)
    loop(n, BigInt(1))
