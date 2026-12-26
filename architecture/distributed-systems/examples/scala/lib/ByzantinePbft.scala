package distsys

import scala.collection.mutable

/** Byzantine/crash tolerance bound: N >= 3f + 1. */
def canTolerateByzantine(N: Int, f: Int): Boolean =
  val honestRespondents = N - 2 * f
  honestRespondents > f

/** PBFT three-phase state machine simulator for one sequence number. */
final class PbftNode(val id: Int, totalNodes: Int = 4):
  val N: Int = totalNodes
  val f: Int = (totalNodes - 1) / 3

  private var accepted: Option[(Int, Int, String)] = None
  // The first vote of each node counts. Votes may come before the pre-prepare.
  private val prepareVotes = mutable.Map.empty[Int, String]
  private val commitVotes = mutable.Map.empty[Int, String]

  /** Accepts one digest for the slot. A second digest for the same slot is refused. */
  def handlePrePrepare(view: Int, seq: Int, digest: String): Boolean =
    if view < 0 || seq < 0 || digest.isEmpty then false
    else
      if accepted.isEmpty then accepted = Some((view, seq, digest))
      accepted.contains((view, seq, digest))

  def handlePrepare(fromNode: Int, digest: String): Boolean =
    if !prepareVotes.contains(fromNode) then prepareVotes(fromNode) = digest
    prepared

  def handleCommit(fromNode: Int, digest: String): Boolean =
    if !commitVotes.contains(fromNode) then commitVotes(fromNode) = digest
    committed

  /** The pre-prepare, which is the vote of the primary, and 2f matching prepares of backups. */
  def prepared: Boolean = accepted.exists { case (view, _, digest) =>
    val primary = view % N
    prepareVotes.count { case (from, voted) => from != primary && voted == digest } >= 2 * f
  }

  /** Prepared and 2f + 1 matching commits. */
  def committed: Boolean = prepared && accepted.exists { case (_, _, digest) =>
    commitVotes.count { case (_, voted) => voted == digest } >= 2 * f + 1
  }
