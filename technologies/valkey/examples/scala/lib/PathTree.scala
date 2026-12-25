package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8
import scala.collection.mutable

object PathTree:
  final case class Entry[V](path: String, value: V)

  private final class Node[V]:
    var value: Option[V] = None
    val children: mutable.Map[Byte, Node[V]] = mutable.Map.empty

/** Values stored at byte paths. Finds all stored paths that are a prefix of a
  * query.
  */
final class PathTree[V]:
  import PathTree.{Entry, Node}

  private val root = Node[V]()

  def set(path: String, value: V): Unit =
    var node = root
    for byte <- path.getBytes(UTF_8) do
      node = node.children.getOrElseUpdate(byte, Node[V]())
    node.value = Some(value)

  /** The stored paths that are a prefix of `query`, from the longest to the
    * shortest.
    */
  def prefixes(query: String): List[Entry[V]] =
    val bytes = query.getBytes(UTF_8)
    var found = List.empty[Entry[V]]
    var node: Option[Node[V]] = Some(root)
    var length = 0
    // invariant: `node` is reached by the first `length` bytes of the query,
    // and `found` holds every shorter stored prefix, longest first
    while node.isDefined do
      val current = node.get
      current.value.foreach: value =>
        found = Entry(String(bytes, 0, length, UTF_8), value) :: found
      if length == bytes.length then node = None
      else
        node = current.children.get(bytes(length))
        length += 1
    found

  def longestPrefix(query: String): Option[Entry[V]] =
    prefixes(query).headOption
