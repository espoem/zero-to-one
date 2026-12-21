package datasys

import scala.collection.mutable.ArrayBuffer

/** B+Tree with order M: at most M children per internal node and at most M - 1 keys per node. */
final class BPlusTree[K, V](val order: Int = 4)(using ord: Ordering[K]):
  if order < 3 then throw new IllegalArgumentException("B+Tree order must be at least 3")

  private sealed trait Node:
    def keys: ArrayBuffer[K]
    def isLeaf: Boolean

  private final class Leaf(
      val keys: ArrayBuffer[K],
      val values: ArrayBuffer[V],
      var next: Option[Leaf]
  ) extends Node:
    def isLeaf: Boolean = true

  private final class Internal(
      val keys: ArrayBuffer[K],
      val children: ArrayBuffer[Node]
  ) extends Node:
    def isLeaf: Boolean = false

  private final case class Split(promotedKey: K, newNode: Node)

  private var root: Node = new Leaf(ArrayBuffer.empty, ArrayBuffer.empty, None)

  private def trimEndTo[A](buf: ArrayBuffer[A], newLength: Int): Unit =
    while buf.length > newLength do buf.remove(buf.length - 1)

  def get(key: K): Option[V] =
    var curr = root
    while !curr.isLeaf do
      val internal = curr.asInstanceOf[Internal]
      var idx = 0
      while idx < internal.keys.length && ord.gteq(key, internal.keys(idx)) do idx += 1
      curr = internal.children(idx)

    val leaf = curr.asInstanceOf[Leaf]
    var idx = 0
    var found = -1
    while idx < leaf.keys.length && found < 0 do
      if ord.equiv(leaf.keys(idx), key) then found = idx
      idx += 1
    if found >= 0 then Some(leaf.values(found)) else None

  def insert(key: K, value: V): Unit =
    insertInternal(root, key, value) match
      case Some(split) =>
        val newRoot = new Internal(
          ArrayBuffer(split.promotedKey),
          ArrayBuffer(root, split.newNode)
        )
        root = newRoot
      case None => ()

  private def insertInternal(node: Node, key: K, value: V): Option[Split] =
    if node.isLeaf then
      val leaf = node.asInstanceOf[Leaf]
      var idx = 0
      while idx < leaf.keys.length && ord.lt(leaf.keys(idx), key) do idx += 1

      if idx < leaf.keys.length && ord.equiv(leaf.keys(idx), key) then
        leaf.values(idx) = value
        None
      else
        leaf.keys.insert(idx, key)
        leaf.values.insert(idx, value)

        if leaf.keys.length < order then None
        else
          val mid = leaf.keys.length / 2
          val rightKeys = ArrayBuffer.from(leaf.keys.drop(mid))
          val rightValues = ArrayBuffer.from(leaf.values.drop(mid))
          trimEndTo(leaf.keys, mid)
          trimEndTo(leaf.values, mid)

          val rightLeaf = new Leaf(rightKeys, rightValues, leaf.next)
          leaf.next = Some(rightLeaf)
          Some(Split(rightKeys(0), rightLeaf))
    else
      val internal = node.asInstanceOf[Internal]
      var idx = 0
      while idx < internal.keys.length && ord.gteq(key, internal.keys(idx)) do idx += 1

      insertInternal(internal.children(idx), key, value) match
        case None => None
        case Some(childSplit) =>
          internal.keys.insert(idx, childSplit.promotedKey)
          internal.children.insert(idx + 1, childSplit.newNode)

          if internal.children.length <= order then None
          else
            val mid = internal.keys.length / 2
            val promotedKey = internal.keys(mid)

            val rightKeys = ArrayBuffer.from(internal.keys.drop(mid + 1))
            val rightChildren = ArrayBuffer.from(internal.children.drop(mid + 1))
            trimEndTo(internal.keys, mid)
            trimEndTo(internal.children, mid + 1)

            val rightInternal = new Internal(rightKeys, rightChildren)
            Some(Split(promotedKey, rightInternal))

  def rangeScan(startKey: K, endKey: K): Vector[(K, V)] =
    var curr = root
    while !curr.isLeaf do
      val internal = curr.asInstanceOf[Internal]
      var idx = 0
      while idx < internal.keys.length && ord.gteq(startKey, internal.keys(idx)) do idx += 1
      curr = internal.children(idx)

    val results = ArrayBuffer.empty[(K, V)]
    var leafOpt: Option[Leaf] = Some(curr.asInstanceOf[Leaf])
    var done = false
    while leafOpt.isDefined && !done do
      val leaf = leafOpt.get
      var i = 0
      while i < leaf.keys.length && !done do
        val k = leaf.keys(i)
        if ord.gteq(k, startKey) && ord.lteq(k, endKey) then results += ((k, leaf.values(i)))
        else if ord.gt(k, endKey) then done = true
        i += 1
      leafOpt = leaf.next

    results.toVector
