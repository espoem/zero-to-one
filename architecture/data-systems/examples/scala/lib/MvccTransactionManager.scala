package datasys

import scala.collection.mutable

final case class VersionedRow[T](
    id: String,
    data: T,
    xmin: Int,
    var xmax: Option[Int]
)

final case class Snapshot(txnId: Int, activeTxnIds: Set[Int])

/** Multi-version transaction manager with snapshot isolation and SSI rw-antidependency tracking. */
final class MvccTransactionManager[T]:
  private var currentTxnId: Int = 1
  val committedTxns: mutable.Set[Int] = mutable.LinkedHashSet.empty
  val activeTxns: mutable.Set[Int] = mutable.LinkedHashSet.empty
  val table: mutable.ArrayBuffer[VersionedRow[T]] = mutable.ArrayBuffer.empty

  // SSI dependency tracking: T -> set of T' where T' -rw-> T, and T -> set of T' where T -rw-> T'.
  val inRwEdges: mutable.Map[Int, mutable.Set[Int]] = mutable.LinkedHashMap.empty
  val outRwEdges: mutable.Map[Int, mutable.Set[Int]] = mutable.LinkedHashMap.empty

  def beginTransaction(): Snapshot =
    val txnId = currentTxnId
    currentTxnId += 1
    val snapshot = Snapshot(txnId, activeTxns.toSet)
    activeTxns += txnId
    inRwEdges(txnId) = mutable.LinkedHashSet.empty
    outRwEdges(txnId) = mutable.LinkedHashSet.empty
    snapshot

  def commit(txnId: Int): Unit =
    if !activeTxns.contains(txnId) then throw new IllegalStateException("Transaction not active")
    activeTxns -= txnId
    committedTxns += txnId

  def abort(txnId: Int): Unit =
    if !activeTxns.contains(txnId) then throw new IllegalStateException("Transaction not active")
    activeTxns -= txnId

  def insert(snapshot: Snapshot, id: String, data: T): Unit =
    table += VersionedRow(id, data, snapshot.txnId, None)

  def update(snapshot: Snapshot, id: String, newData: T): Unit =
    val visible = get(snapshot, id).getOrElse(
      throw new IllegalArgumentException(s"Row $id not found or not visible")
    )

    visible.xmax match
      case Some(xmax) if activeTxns.contains(xmax) || committedTxns.contains(xmax) =>
        throw new IllegalStateException(
          s"Write-write conflict on row $id: already modified by txn $xmax"
        )
      case _ => ()

    visible.xmax = Some(snapshot.txnId)
    table += VersionedRow(id, newData, snapshot.txnId, None)

  def get(snapshot: Snapshot, id: String): Option[VersionedRow[T]] =
    var result: Option[VersionedRow[T]] = None
    var i = table.length - 1
    while i >= 0 && result.isEmpty do
      val row = table(i)
      if row.id == id && isVisible(row, snapshot) then result = Some(row)
      i -= 1
    result

  def scan(snapshot: Snapshot, predicate: T => Boolean = (_: T) => true): Vector[T] =
    val results = mutable.ArrayBuffer.empty[T]
    val seenIds = mutable.HashSet.empty[String]

    var i = table.length - 1
    while i >= 0 do
      val row = table(i)
      if !seenIds.contains(row.id) && isVisible(row, snapshot) then
        seenIds += row.id
        if predicate(row.data) then results += row.data
      i -= 1
    results.toVector

  def isVisible(row: VersionedRow[T], snapshot: Snapshot): Boolean =
    val txnId = snapshot.txnId

    if row.xmin == txnId then row.xmax.isEmpty || !row.xmax.contains(txnId)
    else if row.xmin > txnId then false
    else
      val createdCommitted =
        committedTxns.contains(row.xmin) && !snapshot.activeTxnIds.contains(row.xmin)
      if !createdCommitted then false
      else
        row.xmax match
          case None                                               => true
          case Some(xmax) if xmax == txnId                        => false
          case Some(xmax) if xmax > txnId                         => true
          case Some(xmax) if snapshot.activeTxnIds.contains(xmax) => true
          case Some(xmax)                                         => !committedTxns.contains(xmax)

  /** Registers an rw-antidependency (readerTxnId -> writerTxnId) and rejects dangerous pivots. */
  def recordRwEdge(readerTxnId: Int, writerTxnId: Int): Unit =
    if readerTxnId != writerTxnId then
      outRwEdges.get(readerTxnId).foreach(_ += writerTxnId)
      inRwEdges.get(writerTxnId).foreach(_ += readerTxnId)

      // The new edge can make either end the pivot.
      for txnId <- List(writerTxnId, readerTxnId) do
        if inRwEdges.get(txnId).exists(_.nonEmpty) && outRwEdges.get(txnId).exists(_.nonEmpty) then
          throw new IllegalStateException(
            s"SSI Serialization Failure (Dangerous Structure Detected): Txn $txnId is a pivot between rw-dependencies! Aborting to prevent Write Skew."
          )
