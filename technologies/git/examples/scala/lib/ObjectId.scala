package gittrack

import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.{Arrays, HexFormat}

final case class TreeEntry(mode: String, name: String, id: String)

object ObjectId:

  /** The hash of the type, the length in bytes, a zero byte and the content. */
  def objectId(kind: String, content: Array[Byte], hash: String = "SHA-1"): String =
    val digest = MessageDigest.getInstance(hash)
    digest.update(s"$kind ${content.length}\u0000".getBytes(UTF_8))
    HexFormat.of().formatHex(digest.digest(content))

  /** The content of a tree. A folder is sorted as if its name ended with a slash. */
  def treeContent(entries: Seq[TreeEntry]): Array[Byte] =
    def key(entry: TreeEntry): Array[Byte] =
      (if entry.mode == "40000" then s"${entry.name}/" else entry.name).getBytes(UTF_8)
    val out = ByteArrayOutputStream()
    entries.sortWith((a, b) => Arrays.compareUnsigned(key(a), key(b)) < 0).foreach { entry =>
      out.write(s"${entry.mode} ${entry.name}\u0000".getBytes(UTF_8))
      out.write(HexFormat.of().parseHex(entry.id))
    }
    out.toByteArray
