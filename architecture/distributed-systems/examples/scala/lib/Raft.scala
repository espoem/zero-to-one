package distsys

import scala.collection.mutable

final case class RaftLogEntry(term: Int, index: Int, cmd: String)

enum ServerState:
  case Follower, Candidate, Leader

final case class ElectionRequest(term: Int, lastLogIndex: Int, lastLogTerm: Int)

/** Raft server: elections, log replication, commit index tracking. */
final class RaftServer(val id: Int):
  var currentTerm = 0
  var votedFor: Option[Int] = None
  var log: Vector[RaftLogEntry] = Vector(RaftLogEntry(0, 0, "__INIT__"))
  var commitIndex = 0
  var lastApplied = 0

  var state: ServerState = ServerState.Follower
  val votesReceived: mutable.Set[Int] = mutable.Set.empty[Int]

  def lastLog: RaftLogEntry = log.last

  def startElection(): ElectionRequest =
    state = ServerState.Candidate
    currentTerm += 1
    votedFor = Some(id)
    votesReceived.clear()
    votesReceived += id
    ElectionRequest(currentTerm, lastLog.index, lastLog.term)

  def handleRequestVote(
      candidateId: Int,
      candidateTerm: Int,
      candidateLastIndex: Int,
      candidateLastTerm: Int
  ): Boolean =
    if candidateTerm > currentTerm then
      currentTerm = candidateTerm
      state = ServerState.Follower
      votedFor = None

    if candidateTerm < currentTerm then false
    else
      val myLast = lastLog
      val isUpToDate =
        candidateLastTerm > myLast.term ||
          (candidateLastTerm == myLast.term && candidateLastIndex >= myLast.index)
      if (votedFor.isEmpty || votedFor.contains(candidateId)) && isUpToDate then
        votedFor = Some(candidateId)
        true
      else false

  def recordVote(voterId: Int, granted: Boolean, clusterSize: Int): Boolean =
    if state != ServerState.Candidate then false
    else if granted then
      votesReceived += voterId
      val majority = clusterSize / 2 + 1
      if votesReceived.size >= majority then
        state = ServerState.Leader
        true
      else false
    else false

  def replicateCommand(cmd: String): RaftLogEntry =
    if state != ServerState.Leader then throw new IllegalStateException("Not leader")
    val newEntry = RaftLogEntry(currentTerm, lastLog.index + 1, cmd)
    log = log :+ newEntry
    newEntry

  def handleAppendEntries(
      term: Int,
      prevLogIndex: Int,
      prevLogTerm: Int,
      entries: Seq[RaftLogEntry],
      leaderCommit: Int
  ): Boolean =
    if term > currentTerm then
      currentTerm = term
      state = ServerState.Follower
      votedFor = None

    // A candidate learns that this term already has a leader.
    if term == currentTerm && state == ServerState.Candidate then state = ServerState.Follower

    if term < currentTerm then false
    else if log.length <= prevLogIndex || log(prevLogIndex).term != prevLogTerm
    then false
    else
      var insertIdx = prevLogIndex + 1
      for entry <- entries do
        if insertIdx < log.length then
          if log(insertIdx).term != entry.term then log = log.take(insertIdx) :+ entry
        else log = log :+ entry
        insertIdx += 1
      // Entries after the last new one are not verified. They may come from an old leader.
      val lastNewIndex = prevLogIndex + entries.length
      commitIndex = math.max(commitIndex, math.min(leaderCommit, lastNewIndex))
      true
