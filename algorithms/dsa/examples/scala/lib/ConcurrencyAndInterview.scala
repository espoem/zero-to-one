package dsa

/** Treiber Stack: LIFO lock-free stack pattern.
  *
  * Scala-specific note: this model runs on a single JVM thread and emulates the compare-and-swap
  * retry loop from the TypeScript baseline. Because nothing can interleave between reading `top`
  * and comparing it with `eq`, each CAS attempt succeeds immediately; the snapshot/compare
  * structure is retained so the algorithm stays faithful to the lock-free pattern. A production JVM
  * version would use AtomicReference/compareAndSet and a tagged pointer or hazard pointers to
  * prevent ABA corruption under real concurrency.
  */
final class TreiberStack[T]:
  private final class StackNode(val value: T, var next: StackNode)
  private var top: StackNode = null
  private var opCount = 0L

  def push(value: T): Unit =
    val newNode = new StackNode(value, null)
    var done = false
    while !done do
      val oldTop = top
      newNode.next = oldTop
      opCount += 1L
      if top eq oldTop then
        top = newNode
        done = true

  def pop(): Option[T] =
    var done = false
    var result: Option[T] = None
    while !done do
      val oldTop = top
      opCount += 1L
      if oldTop == null then done = true
      else
        val nextNode = oldTop.next
        if top eq oldTop then
          top = nextNode
          result = Some(oldTop.value)
          done = true
    result

  def isEmpty: Boolean = top == null

def hasWaitCycle(edges: Seq[(String, String)]): Boolean =
  val adjacency = scala.collection.mutable.HashMap
    .empty[String, scala.collection.mutable.ArrayBuffer[String]]
  for (from, to) <- edges do
    adjacency.getOrElseUpdate(
      from,
      scala.collection.mutable.ArrayBuffer.empty[String]
    ) += to
  val visiting = scala.collection.mutable.HashSet.empty[String]
  val visited = scala.collection.mutable.HashSet.empty[String]

  def visit(node: String): Boolean =
    if visiting.contains(node) then true
    else if visited.contains(node) then false
    else
      visiting += node
      var found = false
      adjacency.get(node) match
        case Some(neighbors) =>
          var i = 0
          while i < neighbors.length && !found do
            if visit(neighbors(i)) then found = true
            i += 1
        case None => ()
      if found then true
      else
        visiting -= node
        visited += node
        false

  adjacency.keys.exists(visit)
