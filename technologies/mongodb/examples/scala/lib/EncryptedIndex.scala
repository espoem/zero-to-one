package mongotrack

import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** A token or tag as hexadecimal text, so that it can be a key of a map. */
type Tag = String

private def hmac(key: String, text: String): Tag =
  val mac = Mac.getInstance("HmacSHA256")
  mac.init(SecretKeySpec(key.getBytes("UTF-8"), "HmacSHA256"))
  HexFormat.of.formatHex(mac.doFinal(text.getBytes("UTF-8")))

/** Runs in the program. The tokens say nothing about the value. */
def tokensOf(key: String, value: String, partitions: Int): Vector[Tag] =
  Vector.tabulate(partitions)(n => hmac(key, s"$n/$value"))

/** Runs on the server, which never sees the key or a value. */
final case class TagIndex(
    counters: Map[Tag, Int] = Map.empty,
    ids: Map[Tag, String] = Map.empty
):
  /** Each entry gets another tag, also when the token is the same. */
  def add(id: String, token: Tag): TagIndex =
    val counter = hmac(token, "counter")
    val next = counters.getOrElse(counter, 0) + 1
    TagIndex(
      counters + (counter -> next),
      ids + (hmac(token, next.toString) -> id)
    )

  /** Calculates the tags of all entries again, one after the other. */
  def find(tokens: Seq[Tag]): Seq[String] =
    for
      token <- tokens
      n <- 1 to counters.getOrElse(hmac(token, "counter"), 0)
    yield ids(hmac(token, n.toString))
