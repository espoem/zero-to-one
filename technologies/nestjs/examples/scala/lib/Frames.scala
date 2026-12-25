package nesttrack

import scala.annotation.tailrec

/** The message format of the TCP transport: the length, a `#` and the text. The
  * length counts UTF-16 units, as `length` does in JavaScript and on the JVM.
  */
object Frames:
  def frame(text: String): String = s"${text.length}#$text"

  /** Returns the complete messages and the rest. Give the rest back with the
    * next chunk.
    */
  def read(buffer: String, maxLength: Int): (List[String], String) =
    @tailrec
    def next(rest: String, found: List[String]): (List[String], String) =
      val (digits, marked) = rest.span(_ != '#')
      val wrong = digits.length > 15 || digits.exists(c => c < '0' || c > '9')
      require(
        !wrong && (marked.isEmpty || digits.nonEmpty),
        "A message must begin with its length."
      )
      val size = if digits.isEmpty then 0L else digits.toLong
      require(size <= maxLength, "The message is too long.")
      if marked.length <= size then (found.reverse, rest)
      else
        val (text, after) = marked.tail.splitAt(size.toInt)
        next(after, text :: found)
    next(buffer, Nil)
