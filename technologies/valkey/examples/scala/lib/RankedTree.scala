package valkeytrack

import scala.annotation.tailrec
import scala.collection.mutable.ArrayBuffer

object RankedTree:
  private enum Node[T]:
    case Leaf(items: ArrayBuffer[T])

    /** `sizes(i)` is the number of items below `children(i)`, `lowest(i)` the
      * first of them.
      */
    case Inner(
        children: ArrayBuffer[Node[T]],
        sizes: ArrayBuffer[Int],
        lowest: ArrayBuffer[T]
    )

  private def sizeOf[T](node: Node[T]): Int = node match
    case Node.Leaf(items)        => items.length
    case Node.Inner(_, sizes, _) => sizes.sum

  private def lowestOf[T](node: Node[T]): T = node match
    case Node.Leaf(items)         => items.head
    case Node.Inner(_, _, lowest) => lowest.head

/** A sorted collection without duplicates that knows the position of every
  * item.
  */
final class RankedTree[T](compare: (T, T) => Int, capacity: Int = 61):
  if capacity < 3 then
    throw IllegalArgumentException(
      "a node needs room for at least three entries"
    )

  import RankedTree.{Node, lowestOf, sizeOf}

  private var root: Node[T] = Node.Leaf(ArrayBuffer.empty[T])
  private var count = 0

  def size: Int = count

  /** Returns false if the item was there before. */
  def insert(item: T): Boolean =
    val (added, right) = insertInto(root, item)
    right.foreach(node => root = parentOf(ArrayBuffer(root, node)))
    if added then count += 1
    added

  /** Returns false if the item was not there. */
  def delete(item: T): Boolean =
    if !deleteFrom(root, item) then false
    else
      count -= 1
      var done = false
      while !done do
        root match
          case Node.Inner(children, _, _) if children.length == 1 =>
            root = children.head
          case _ =>
            done = true
      true

  /** How many items come before this one, or None if the item is missing. */
  def rankOf(item: T): Option[Int] =
    // invariant: `before` items lie to the left of `node`, and the item can only be below `node`
    @tailrec
    def loop(node: Node[T], before: Int): Option[Int] = node match
      case inner @ Node.Inner(children, sizes, _) =>
        val index = childFor(inner, item)
        var added = 0
        var i = 0
        while i < index do
          added += sizes(i)
          i += 1
        loop(children(index), before + added)
      case Node.Leaf(items) =>
        val position = firstNotBelow(items, item)
        if position < items.length && compare(items(position), item) == 0 then
          Some(before + position)
        else None
    loop(root, 0)

  /** The item at this position, counted from 0. */
  def at(rank: Int): Option[T] =
    if rank < 0 || rank >= count then None
    else
      @tailrec
      def loop(node: Node[T], left: Int): T = node match
        case Node.Inner(children, sizes, _) =>
          var index = 0
          var remaining = left
          while remaining >= sizes(index) do
            remaining -= sizes(index)
            index += 1
          loop(children(index), remaining)
        case Node.Leaf(items) =>
          items(left)
      Some(loop(root, rank))

  private def insertInto(node: Node[T], item: T): (Boolean, Option[Node[T]]) =
    node match
      case Node.Leaf(items) =>
        val position = firstNotBelow(items, item)
        if position < items.length && compare(items(position), item) == 0 then
          (false, None)
        else
          items.insert(position, item)
          if items.length <= capacity then (true, None)
          else
            val half = items.length >> 1
            val rightItems = items.slice(half, items.length)
            items.dropRightInPlace(items.length - half)
            (true, Some(Node.Leaf(rightItems)))
      case inner @ Node.Inner(children, sizes, lowest) =>
        val index = childFor(inner, item)
        val (added, right) = insertInto(children(index), item)
        if !added then (false, None)
        else
          refresh(inner, index)
          right match
            case None            => (true, None)
            case Some(rightNode) =>
              children.insert(index + 1, rightNode)
              sizes.insert(index + 1, sizeOf(rightNode))
              lowest.insert(index + 1, lowestOf(rightNode))
              if children.length <= capacity then (true, None)
              else
                val half = children.length >> 1
                val rightChildren = children.slice(half, children.length)
                val rightSizes = sizes.slice(half, sizes.length)
                val rightLowest = lowest.slice(half, lowest.length)
                children.dropRightInPlace(children.length - half)
                sizes.dropRightInPlace(sizes.length - half)
                lowest.dropRightInPlace(lowest.length - half)
                (true, Some(Node.Inner(rightChildren, rightSizes, rightLowest)))

  private def deleteFrom(node: Node[T], item: T): Boolean = node match
    case Node.Leaf(items) =>
      val position = firstNotBelow(items, item)
      if position >= items.length || compare(items(position), item) != 0 then
        false
      else
        items.remove(position, 1)
        true
    case inner @ Node.Inner(children, sizes, lowest) =>
      val index = childFor(inner, item)
      if !deleteFrom(children(index), item) then false
      else
        if sizes(index) == 1 then
          children.remove(index, 1)
          sizes.remove(index, 1)
          lowest.remove(index, 1)
        else refresh(inner, index)
        true

  private def parentOf(children: ArrayBuffer[Node[T]]): Node.Inner[T] =
    Node.Inner(children, children.map(sizeOf), children.map(lowestOf))

  private def refresh(node: Node.Inner[T], index: Int): Unit =
    node.sizes(index) = sizeOf(node.children(index))
    node.lowest(index) = lowestOf(node.children(index))

  /** The last child that starts at or before the item, or the first child. */
  private def childFor(node: Node.Inner[T], item: T): Int =
    val next = node.lowest.indexWhere(lowest => compare(lowest, item) > 0)
    if next == -1 then node.children.length - 1
    else math.max(0, next - 1)

  private def firstNotBelow(items: ArrayBuffer[T], item: T): Int =
    var low = 0
    var high = items.length
    // invariant: items before `low` are smaller, items from `high` on are not
    while low < high do
      val middle = (low + high) >> 1
      if compare(items(middle), item) < 0 then low = middle + 1
      else high = middle
    low
