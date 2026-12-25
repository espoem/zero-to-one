package fastapitrack

enum Message:
  /** `length` is the value of `content-length`, if the application sends it. */
  case Start(length: Option[Int])
  case Body(size: Int, more: Boolean)

/** What a server remembers about one response. `left` are the bytes that
  * `content-length` still promises.
  */
enum ResponseState:
  case Waiting
  case Started(left: Option[Int])
  case Complete

  /** Checks one message of the application and returns the next state. */
  def accept(message: Message): Either[String, ResponseState] =
    (this, message) match
      case (Complete, _) => Left("the response is already complete")
      case (Waiting, Message.Start(length)) => Right(Started(length))
      case (Waiting, _)                     => Left("the start is missing")
      case (Started(_), Message.Start(_))   =>
        Left("the response has already started")
      case (Started(before), Message.Body(size, more)) =>
        val left = before.map(_ - size)
        if left.exists(_ < 0) then Left("more bytes than promised")
        else if more then Right(Started(left))
        else if left.exists(_ > 0) then Left("fewer bytes than promised")
        else Right(Complete)

  /** What the server can still do for the client after the application has
    * failed.
    */
  def afterFailure: String = this match
    case Waiting    => "send 500"
    case Started(_) => "close connection"
    case Complete   => "nothing"
