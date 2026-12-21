package distsys

import scala.collection.mutable

/** Byzantine/crash tolerance bound: N >= 3f + 1. */
def canTolerateByzantine(N: Int, f: Int): Boolean =
  val honestRespondents = N - 2 * f
  honestRespondents > f

/** PBFT three-phase state machine simulator. */
final class PbftNode(val id: Int, totalNodes: Int = 4):
  val N: Int = totalNodes
  val f: Int = (totalNodes - 1) / 3

  var prepared = false
  var committed = false

  private val prepareVotes = mutable.Set.empty[Int]
  private val commitVotes = mutable.Set.empty[Int]

  def handlePrePrepare(view: Int, seq: Int, digest: String): Boolean =
    view >= 0 && seq >= 0 && digest.nonEmpty

  def handlePrepare(
      fromNode: Int,
      digest: String,
      expectedDigest: String
  ): Boolean =
    if digest != expectedDigest then false
    else
      prepareVotes += fromNode
      if prepareVotes.size >= 2 * f then prepared = true
      prepared

  def handleCommit(
      fromNode: Int,
      digest: String,
      expectedDigest: String
  ): Boolean =
    if digest != expectedDigest then false
    else
      commitVotes += fromNode
      if commitVotes.size >= 2 * f + 1 then committed = true
      committed
