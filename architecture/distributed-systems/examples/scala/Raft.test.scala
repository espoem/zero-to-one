package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RaftTest extends ScalaCheckSuite:

  test(
    "election safety: at most one leader per term; followers deny second candidate"
  ) {
    val cluster = Vector(RaftServer(0), RaftServer(1), RaftServer(2))
    val req = cluster(0).startElection()
    assertEquals(cluster(0).state, ServerState.Candidate)
    assertEquals(req.term, 1)

    val v1 = cluster(1).handleRequestVote(
      0,
      req.term,
      req.lastLogIndex,
      req.lastLogTerm
    )
    assertEquals(v1, true)
    val won = cluster(0).recordVote(1, v1, cluster.length)
    assertEquals(won, true)
    assertEquals(cluster(0).state, ServerState.Leader)

    val v0For2 = cluster(0).handleRequestVote(2, 1, 0, 0)
    val v1For2 = cluster(1).handleRequestVote(2, 1, 0, 0)
    assertEquals(v0For2, false)
    assertEquals(v1For2, false)

    val leaders =
      cluster.filter(s => s.state == ServerState.Leader && s.currentTerm == 1)
    assertEquals(leaders.length, 1)
  }

  test("log matching: follower truncates uncommitted conflicting suffix") {
    val leader = RaftServer(0)
    val follower = RaftServer(1)

    leader.currentTerm = 2
    leader.state = ServerState.Leader
    leader.log = Vector(
      RaftLogEntry(0, 0, "__INIT__"),
      RaftLogEntry(1, 1, "set x=1"),
      RaftLogEntry(2, 2, "set x=2")
    )

    follower.currentTerm = 2
    follower.log = Vector(
      RaftLogEntry(0, 0, "__INIT__"),
      RaftLogEntry(1, 1, "set x=1"),
      RaftLogEntry(1, 2, "set x=CONFLICT")
    )

    val success = follower.handleAppendEntries(2, 1, 1, Seq(leader.log(2)), 2)
    assertEquals(success, true)
    assertEquals(follower.log(2).cmd, "set x=2")
    assertEquals(follower.log(2).term, 2)
    assertEquals(follower.log, leader.log)
    assertEquals(follower.commitIndex, 2)
  }

  test("voting restriction prevents stale nodes from winning elections") {
    val s0 = RaftServer(0)
    val s1 = RaftServer(1)
    s0.log = s0.log :+ RaftLogEntry(2, 5, "cmd5")
    s0.currentTerm = 2
    s1.log = s1.log :+ RaftLogEntry(1, 2, "cmd2")
    s1.currentTerm = 3

    val voteGranted = s0.handleRequestVote(1, s1.currentTerm, 2, 1)
    assertEquals(voteGranted, false)
    // Higher-term candidate still steps s0 down and clears its vote.
    assertEquals(s0.currentTerm, 3)
    assertEquals(s0.state, ServerState.Follower)
    assertEquals(s0.votedFor, None)
  }

  test(
    "Raft edge cases: elections, vote thresholds, replication and append entries"
  ) {
    val server = RaftServer(0)
    val first = server.startElection()
    assertEquals(first, ElectionRequest(1, 0, 0))
    assertEquals(server.votedFor, Some(0))
    assert(server.votesReceived.contains(0))
    assertEquals(server.recordVote(0, granted = true, clusterSize = 3), false)
    assertEquals(server.recordVote(1, granted = false, clusterSize = 3), false)
    assertEquals(server.recordVote(1, granted = true, clusterSize = 3), true)
    assertEquals(server.state, ServerState.Leader)

    // Idempotent re-grant to the same candidate in the same term.
    assertEquals(server.handleRequestVote(0, 1, 0, 0), true)
    // Different candidate in same term denied.
    assertEquals(server.handleRequestVote(2, 1, 0, 0), false)
    // Stale term denied without mutating state.
    assertEquals(server.handleRequestVote(2, 0, 0, 0), false)
    assertEquals(server.currentTerm, 1)

    // Replication works only on a leader.
    val entry = server.replicateCommand("set x=1")
    assertEquals(entry, RaftLogEntry(1, 1, "set x=1"))
    val follower = RaftServer(1)
    intercept[IllegalStateException] {
      follower.replicateCommand("nope")
    }
    val candidate = RaftServer(2)
    candidate.startElection()
    intercept[IllegalStateException] {
      candidate.replicateCommand("nope")
    }

    // Equal-term entries are not overwritten even if cmd differs.
    val follower2 = RaftServer(3)
    follower2.currentTerm = 1
    follower2.log = Vector(
      RaftLogEntry(0, 0, "__INIT__"),
      RaftLogEntry(1, 1, "original")
    )
    val sameTerm = follower2.handleAppendEntries(
      1,
      0,
      0,
      Seq(RaftLogEntry(1, 1, "different")),
      0
    )
    assertEquals(sameTerm, true)
    assertEquals(follower2.log(1).cmd, "original")

    // Prev mismatch and stale term reject; higher term resets to follower first.
    assertEquals(follower2.handleAppendEntries(0, 0, 0, Seq.empty, 0), false)
    assertEquals(follower2.handleAppendEntries(2, 9, 2, Seq.empty, 0), false)
    assertEquals(follower2.state, ServerState.Follower)
    assertEquals(follower2.currentTerm, 2)
    assertEquals(follower2.votedFor, None)
    assertEquals(follower2.commitIndex, 0)

    // leaderCommit clamps to last log index and never regresses.
    val committed = follower2.handleAppendEntries(
      2,
      1,
      1,
      Seq(RaftLogEntry(2, 2, "second")),
      99
    )
    assertEquals(committed, true)
    assertEquals(follower2.commitIndex, 2)
    assertEquals(
      follower2.log.map(_.cmd),
      Vector("__INIT__", "original", "second")
    )
    assertEquals(follower2.handleAppendEntries(2, 1, 1, Seq.empty, 1), true)
    assertEquals(follower2.commitIndex, 2)

    // Empty append entries commit only up to the verified index, because the next entry may be stale.
    val follower3 = RaftServer(4)
    follower3.log = Vector(
      RaftLogEntry(0, 0, "__INIT__"),
      RaftLogEntry(1, 1, "a"),
      RaftLogEntry(1, 2, "b")
    )
    assertEquals(follower3.handleAppendEntries(1, 1, 1, Seq.empty, 2), true)
    assertEquals(follower3.commitIndex, 1)

    // A candidate steps down for the leader of its own term.
    val sameTermCandidate = RaftServer(5)
    sameTermCandidate.startElection()
    assertEquals(sameTermCandidate.handleAppendEntries(1, 0, 0, Seq.empty, 0), true)
    assertEquals(sameTermCandidate.state, ServerState.Follower)
  }

  test("recordVote thresholds for different cluster sizes") {
    val s3 = RaftServer(0)
    s3.startElection()
    assertEquals(s3.recordVote(1, granted = true, clusterSize = 3), true)
    assertEquals(s3.state, ServerState.Leader)

    val s4 = RaftServer(0)
    s4.startElection()
    assertEquals(s4.recordVote(1, granted = true, clusterSize = 4), false)
    assertEquals(s4.recordVote(2, granted = true, clusterSize = 4), true)

    val s1 = RaftServer(0)
    s1.startElection()
    assertEquals(s1.state, ServerState.Candidate)
    assertEquals(s1.recordVote(0, granted = false, clusterSize = 1), false)
    assertEquals(s1.recordVote(1, granted = true, clusterSize = 1), true)
    assertEquals(s1.state, ServerState.Leader)

    val notCandidate = RaftServer(0)
    assertEquals(
      notCandidate.recordVote(1, granted = true, clusterSize = 3),
      false
    )
    assertEquals(notCandidate.state, ServerState.Follower)
  }

  property("handleRequestVote matches an independent voting-rule oracle") {
    val genVoted =
      Gen.choose(0, 4).map(i => if i == 0 then None else Some(i - 1))
    val genEntry = for
      term <- Gen.choose(0, 4)
      cmd <- Gen.oneOf("a", "b", "c")
    yield (term, cmd)
    val genScenario =
      for
        initTerm <- Gen.choose(0, 4)
        initVoted <- genVoted
        initState <- Gen.oneOf(
          ServerState.Follower,
          ServerState.Candidate,
          ServerState.Leader
        )
        len <- Gen.choose(1, 4)
        raw <- Gen.listOfN(len, genEntry)
        candidateId <- Gen.choose(0, 3)
        candTerm <- Gen.choose(0, 6)
        candLastIndex <- Gen.choose(0, 6)
        candLastTerm <- Gen.choose(0, 5)
      yield
        val log = raw.zipWithIndex.map { case ((term, cmd), i) =>
          RaftLogEntry(term, i, cmd)
        }.toVector
        (
          initTerm,
          initVoted,
          initState,
          log,
          candidateId,
          candTerm,
          candLastIndex,
          candLastTerm
        )
    forAll(genScenario) {
      case (
            initTerm,
            initVoted,
            initState,
            log,
            candidateId,
            candTerm,
            candLastIndex,
            candLastTerm
          ) =>
        val server = RaftServer(0)
        server.currentTerm = initTerm
        server.votedFor = initVoted
        server.state = initState
        server.log = log

        var expTerm = initTerm
        var expVoted = initVoted
        var expState = initState
        if candTerm > expTerm then
          expTerm = candTerm
          expState = ServerState.Follower
          expVoted = None
        val granted =
          if candTerm < expTerm then false
          else
            val last = log.last
            val upToDate =
              candLastTerm > last.term ||
                (candLastTerm == last.term && candLastIndex >= last.index)
            if (expVoted.isEmpty || expVoted.contains(candidateId)) && upToDate
            then
              expVoted = Some(candidateId)
              true
            else false

        val result =
          server.handleRequestVote(
            candidateId,
            candTerm,
            candLastIndex,
            candLastTerm
          )
        assertEquals(result, granted)
        assertEquals(server.currentTerm, expTerm)
        assertEquals(server.votedFor, expVoted)
        assertEquals(server.state, expState)
        assertEquals(server.log, log)
    }
  }

  property("handleAppendEntries matches an independent log/commit oracle") {
    val genVoted =
      Gen.choose(0, 4).map(i => if i == 0 then None else Some(i - 1))
    val genEntry = for
      term <- Gen.choose(0, 4)
      cmd <- Gen.oneOf("a", "b", "c")
    yield (term, cmd)
    val genScenario =
      for
        initTerm <- Gen.choose(0, 4)
        initVoted <- genVoted
        initState <- Gen.oneOf(
          ServerState.Follower,
          ServerState.Candidate,
          ServerState.Leader
        )
        len <- Gen.choose(1, 4)
        raw <- Gen.listOfN(len, genEntry)
        initCommit <- Gen.choose(0, 3)
        term <- Gen.choose(0, 5)
        prevIdx <- Gen.choose(0, 6)
        prevTerm <- Gen.choose(0, 4)
        entryCount <- Gen.choose(0, 3)
        rawEntries <- Gen.listOfN(
          entryCount,
          for
            t <- Gen.choose(0, 4)
            idx <- Gen.choose(1, 6)
            cmd <- Gen.oneOf("x", "y", "z")
          yield (t, idx, cmd)
        )
        leaderCommit <- Gen.choose(0, 8)
      yield
        val log = raw.zipWithIndex.map { case ((t, cmd), i) =>
          RaftLogEntry(t, i, cmd)
        }.toVector
        val entries = rawEntries.map { case (t, idx, cmd) =>
          RaftLogEntry(t, idx, cmd)
        }
        (
          initTerm,
          initVoted,
          initState,
          log,
          initCommit,
          term,
          prevIdx,
          prevTerm,
          entries,
          leaderCommit
        )
    forAll(genScenario) {
      case (
            initTerm,
            initVoted,
            initState,
            initLog,
            initCommit,
            term,
            prevIdx,
            prevTerm,
            entries,
            leaderCommit
          ) =>
        val server = RaftServer(0)
        server.currentTerm = initTerm
        server.votedFor = initVoted
        server.state = initState
        server.log = initLog
        server.commitIndex = initCommit

        var expTerm = initTerm
        var expVoted = initVoted
        var expState = initState
        var expLog = initLog
        var expCommit = initCommit
        if term > expTerm then
          expTerm = term
          expState = ServerState.Follower
          expVoted = None
        if term == expTerm && expState == ServerState.Candidate then expState = ServerState.Follower
        val expResult =
          if term < expTerm then false
          else if expLog.length <= prevIdx || expLog(prevIdx).term != prevTerm
          then false
          else
            var insertIdx = prevIdx + 1
            for entry <- entries do
              if insertIdx < expLog.length then
                if expLog(insertIdx).term != entry.term then
                  expLog = expLog.take(insertIdx) :+ entry
              else expLog = expLog :+ entry
              insertIdx += 1
            expCommit = math.max(expCommit, math.min(leaderCommit, prevIdx + entries.length))
            true

        val result =
          server.handleAppendEntries(
            term,
            prevIdx,
            prevTerm,
            entries,
            leaderCommit
          )
        assertEquals(result, expResult)
        assertEquals(server.currentTerm, expTerm)
        assertEquals(server.votedFor, expVoted)
        assertEquals(server.state, expState)
        assertEquals(server.log, expLog)
        assertEquals(server.commitIndex, expCommit)
    }
  }
