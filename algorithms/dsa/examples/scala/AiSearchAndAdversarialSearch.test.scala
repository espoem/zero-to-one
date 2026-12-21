package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class AiSearchAndAdversarialSearchSuite extends ScalaCheckSuite {
  private def parseBoard(s: String): Board =
    s.map {
      case 'X'   => Some(Player.X)
      case 'O'   => Some(Player.O)
      case '.'   => None
      case other => throw new IllegalArgumentException(s"bad cell $other")
    }.toVector

  test(
    "BFS is suboptimal on unequal costs while A* with h = 0 recovers the optimum"
  ) {
    val problem = weightedProblem()
    val bfs = search(problem, FrontierStrategy.Bfs)
    assertEquals(bfs.map(_.actions), Some(Vector("S>G")))
    assertEquals(bfs.map(_.cost), Some(5.0))
    val dijkstra = search(problem, FrontierStrategy.Astar)
    assertEquals(dijkstra.map(_.actions), Some(Vector("S>A", "A>G")))
    assertEquals(dijkstra.map(_.cost), Some(2.0))
  }

  test(
    "inadmissible and admissible heuristics separate A* from greedy best-first"
  ) {
    val problem = weightedProblem()
    val overestimating = (s: String) => if s == "A" then 100.0 else 0.0
    val bad = search(problem, FrontierStrategy.Astar, overestimating)
    assertEquals(bad.map(_.actions), Some(Vector("S>G")))
    assertEquals(bad.map(_.cost), Some(5.0))
    val greedy = search(problem, FrontierStrategy.Greedy, overestimating)
    assertEquals(greedy.map(_.cost), Some(5.0))
    val admissible = (s: String) =>
      s match
        case "S" => 2.0
        case "A" => 1.0
        case "B" => 10.0
        case _   => 0.0
    val good = search(problem, FrontierStrategy.Astar, admissible)
    assertEquals(good.map(_.actions), Some(Vector("S>A", "A>G")))
    assertEquals(good.map(_.cost), Some(2.0))
  }

  test(
    "DFS without explored cycles on a cyclic state space and the cap proves non-termination"
  ) {
    val cyclic = SearchProblem[String](
      initial = "A",
      actions = s =>
        if s == "A" then Vector(SearchEdge("A>B", "B", 1.0))
        else if s == "B" then
          // Stack order: B>A is pushed last, so DFS dives back to A endlessly.
          Vector(SearchEdge("B>G", "G", 1.0), SearchEdge("B>A", "A", 1.0))
        else Vector.empty,
      isGoal = s => s == "G",
      key = s => s
    )
    assertEquals(
      search(
        cyclic,
        FrontierStrategy.Dfs,
        _ => 0.0,
        SearchOptions(useExplored = false, maxExpansions = 50)
      ),
      None
    )
    val solved = search(cyclic, FrontierStrategy.Dfs)
    assertEquals(solved.map(_.actions), Some(Vector("A>B", "B>G")))
  }

  test(
    "maze fixture: all strategies find paths, A*/BFS agree on optimum and sealed mazes fail"
  ) {
    val rows =
      Vector("#####B#", "##### #", "####  #", "#### ##", "     ##", "A######")
    val problem = mazeProblem(rows)
    val goal: Cell = (0, 5)
    val toGoal = (s: Cell) => manhattan(s, goal).toDouble

    val bfs = search(problem, FrontierStrategy.Bfs)
    assert(bfs.nonEmpty)
    val dfs = search(problem, FrontierStrategy.Dfs)
    assertEquals(dfs.map(_.expansions), Some(11))
    val astar = search(problem, FrontierStrategy.Astar, toGoal)
    assertEquals(astar.map(_.cost), bfs.map(_.cost))
    assert(dfs.exists(_.cost >= bfs.get.cost))
    assertEquals(manhattan((0, 0), (2, 3)), 5)
    for state <- bfs.get.states do assert(toGoal(state) <= bfs.get.cost)

    val sealedMaze = mazeProblem(Vector("A#B", "###", "   "))
    assertEquals(search(sealedMaze, FrontierStrategy.Bfs), None)
    assertEquals(
      search(
        sealedMaze,
        FrontierStrategy.Astar,
        s => manhattan(s, (0, 2)).toDouble
      ),
      None
    )
  }

  test(
    "admissible but inconsistent heuristic: closed-set A* differs from tree search"
  ) {
    val edges = Map[String, Vector[SearchEdge[String]]](
      "S" -> Vector(SearchEdge("S>A", "A", 1.0), SearchEdge("S>B", "B", 2.0)),
      "A" -> Vector(SearchEdge("A>B", "B", 0.5)),
      "B" -> Vector(SearchEdge("B>G", "G", 1.0)),
      "G" -> Vector.empty
    )
    val problem = SearchProblem[String](
      initial = "S",
      actions = s => edges.getOrElse(s, Vector.empty),
      isGoal = s => s == "G",
      key = s => s
    )
    val h = (s: String) =>
      s match
        case "S" => 2.5
        case "A" => 1.5
        case "B" => 0.0
        case _   => 0.0
    val graph = search(problem, FrontierStrategy.Astar, h)
    assertEquals(graph.map(_.actions), Some(Vector("S>B", "B>G")))
    assertEquals(graph.map(_.cost), Some(3.0))
    val tree = search(
      problem,
      FrontierStrategy.Astar,
      h,
      SearchOptions(useExplored = false)
    )
    assertEquals(tree.map(_.actions), Some(Vector("S>A", "A>B", "B>G")))
    assertEquals(tree.map(_.cost), Some(2.5))
  }

  test(
    "greedy best-first chases a low-h expensive corridor while A* prefers the cheap path"
  ) {
    val edges = Map[String, Vector[SearchEdge[String]]](
      "S" -> Vector(SearchEdge("S>C", "C", 2.0), SearchEdge("S>O", "O", 1.0)),
      "C" -> Vector(SearchEdge("C>G", "G", 8.0)),
      "O" -> Vector(SearchEdge("O>G", "G", 2.0)),
      "G" -> Vector.empty
    )
    val problem = SearchProblem[String](
      initial = "S",
      actions = s => edges.getOrElse(s, Vector.empty),
      isGoal = s => s == "G",
      key = s => s
    )
    val h = (s: String) =>
      s match
        case "S" => 3.0
        case "C" => 1.0
        case "O" => 2.0
        case _   => 0.0
    val greedy = search(problem, FrontierStrategy.Greedy, h)
    assertEquals(greedy.map(_.actions), Some(Vector("S>C", "C>G")))
    assertEquals(greedy.map(_.cost), Some(10.0))
    val astar = search(problem, FrontierStrategy.Astar, h)
    assertEquals(astar.map(_.actions), Some(Vector("S>O", "O>G")))
    assertEquals(astar.map(_.cost), Some(3.0))
  }

  test("mazeProblem rejects malformed mazes instead of fabricating geometry") {
    val unequal = intercept[IllegalArgumentException] {
      mazeProblem(Vector("A", "##B"))
    }
    assert(unequal.getMessage.contains("equal length"))
    val missingGoal = intercept[IllegalArgumentException] {
      mazeProblem(Vector("A#", "##"))
    }
    assert(missingGoal.getMessage.contains("exactly one goal"))
    val duplicateStart = intercept[IllegalArgumentException] {
      mazeProblem(Vector("ABA", "###"))
    }
    assert(duplicateStart.getMessage.contains("exactly one start"))
  }

  test(
    "sliding puzzle: BFS and A* with tile Manhattan agree on the optimum and path replay"
  ) {
    val goalState = "12345678_"
    val swap = (s: String, i: Int, j: Int) => {
      val cells = s.toCharArray
      val tmp = cells(i)
      cells(i) = cells(j)
      cells(j) = tmp
      new String(cells)
    }
    val blankMoves = Map("left" -> -1, "right" -> 1, "up" -> -3, "down" -> 3)
    var start = goalState
    for move <- Vector("left", "up", "left", "down", "right", "up") do {
      val blank = start.indexOf('_')
      start = swap(start, blank, blank + blankMoves(move))
    }
    val sliding = SearchProblem[String](
      initial = start,
      actions = s => {
        val blank = s.indexOf('_')
        val r = blank / 3
        val c = blank % 3
        val moves = Vector.newBuilder[(String, Int)]
        if c > 0 then moves += (("left", blank - 1))
        if c < 2 then moves += (("right", blank + 1))
        if r > 0 then moves += (("up", blank - 3))
        if r < 2 then moves += (("down", blank + 3))
        moves.result().map { case (action, j) =>
          SearchEdge(action, swap(s, blank, j), 1.0)
        }
      },
      isGoal = s => s == goalState,
      key = s => s
    )
    val tileHeuristic = (s: String) => {
      var total = 0
      var i = 0
      while i < 9 do {
        val tile = s.charAt(i)
        if tile != '_' then {
          val goalIndex = goalState.indexOf(tile)
          total += manhattan((i / 3, i % 3), (goalIndex / 3, goalIndex % 3))
        }
        i += 1
      }
      total.toDouble
    }
    val bfs = search(sliding, FrontierStrategy.Bfs)
    val astar = search(sliding, FrontierStrategy.Astar, tileHeuristic)
    assert(bfs.nonEmpty && astar.nonEmpty)
    assertEquals(astar.get.cost, bfs.get.cost)
    assert(bfs.get.cost <= 6.0)
    assertEquals(astar.get.states.head, start)
    assertEquals(astar.get.states.last, goalState)
    var i = 1
    while i < astar.get.states.length do {
      val prev = astar.get.states(i - 1)
      val cur = astar.get.states(i)
      var diffs = 0
      var k = 0
      while k < 9 do {
        if prev.charAt(k) != cur.charAt(k) then diffs += 1
        k += 1
      }
      assertEquals(diffs, 2)
      i += 1
    }
  }

  private def maskedMaze(mask: Int): (SearchProblem[Cell], Set[String]) = {
    val grid = Array.fill(4, 4)(' ')
    val walls = scala.collection.mutable.HashSet.empty[String]
    grid(0)(0) = 'A'
    grid(3)(3) = 'B'
    var bit = 0
    var r = 0
    while r < 4 do {
      var c = 0
      while c < 4 do {
        if !((r == 0 && c == 0) || (r == 3 && c == 3)) then {
          if ((mask >> bit) & 1) == 1 then {
            grid(r)(c) = '#'
            walls += s"$r,$c"
          }
          bit += 1
        }
        c += 1
      }
      r += 1
    }
    val rows = grid.map(_.mkString).toVector
    (mazeProblem(rows), walls.toSet)
  }

  test(
    "exhaustive 4x4 maze sweep: A* with Manhattan matches BFS optimum and replays legally"
  ) {
    var mask = 0
    var solvable = 0
    while mask < (1 << 14) do {
      val (problem, walls) = maskedMaze(mask)
      val toGoal = (s: Cell) => manhattan(s, (3, 3)).toDouble
      val bfs = search(problem, FrontierStrategy.Bfs)
      val astar = search(problem, FrontierStrategy.Astar, toGoal)
      if bfs.isEmpty then assertEquals(astar, None)
      else {
        solvable += 1
        assert(astar.nonEmpty)
        assertEquals(astar.get.cost, bfs.get.cost)
        assertEquals(astar.get.states.head, ((0, 0): Cell))
        assertEquals(astar.get.states.last, ((3, 3): Cell))
        assertEquals(astar.get.cost, (astar.get.states.length - 1).toDouble)
        var i = 1
        while i < astar.get.states.length do {
          assertEquals(
            manhattan(astar.get.states(i - 1), astar.get.states(i)),
            1
          )
          assert(!walls.contains(problem.key(astar.get.states(i))))
          i += 1
        }
      }
      mask += 1
    }
    assertEquals(solvable, 3828)
  }

  property("A* with Manhattan matches BFS on arbitrary 4x4 wall masks") {
    val genMask = Gen.choose(0, (1 << 14) - 1)
    forAll(genMask) { mask =>
      val (problem, _) = maskedMaze(mask)
      val toGoal = (s: Cell) => manhattan(s, (3, 3)).toDouble
      val bfs = search(problem, FrontierStrategy.Bfs)
      val astar = search(problem, FrontierStrategy.Astar, toGoal)
      assertEquals(astar.map(_.cost), bfs.map(_.cost))
      true
    }
  }

  test("formal game model: Players, Actions, Result, Terminal and Utility") {
    assertEquals(players(EMPTY_BOARD), Player.X)
    assertEquals(actions(EMPTY_BOARD), Vector(0, 1, 2, 3, 4, 5, 6, 7, 8))
    val afterX = result(EMPTY_BOARD, 4)
    assertEquals(afterX(4), Some(Player.X))
    assertEquals(EMPTY_BOARD(4), None)
    assertEquals(players(afterX), Player.O)

    val xWins = parseBoard("XXXOO....")
    assert(terminal(xWins))
    assertEquals(utility(xWins), 1)
    assertEquals(actions(xWins), Vector.empty)
    val drawer = parseBoard("XOXXOOOXX")
    assert(terminal(drawer))
    assertEquals(utility(drawer), 0)
    assertEquals(boardKey(EMPTY_BOARD), ".........")
    assertEquals(boardKey(xWins), "XXXOO....")

    val badCounts = intercept[IllegalArgumentException] {
      players(parseBoard("O........"))
    }
    assert(badCounts.getMessage.contains("unreachable"))
    val occupied = intercept[IllegalArgumentException] {
      result(afterX, 4)
    }
    assert(occupied.getMessage.contains("already occupied"))
    intercept[IndexOutOfBoundsException] {
      result(EMPTY_BOARD, 9)
    }
    intercept[IndexOutOfBoundsException] {
      result(EMPTY_BOARD, -1)
    }
  }

  test(
    "alphaBeta equals memoised minimax on every reachable state and visits fewer nodes"
  ) {
    val values = reachableValues()
    assert(values.size > 5000)
    for (_, rv) <- values if !terminal(rv.board) do {
      assertEquals(alphaBeta(rv.board).value, rv.value)
    }
    assertEquals(values.get(boardKey(EMPTY_BOARD)).map(_.value), Some(0))

    val midgame = parseBoard("X...O....")
    val plainStats = new SearchStats()
    val prunedStats = new SearchStats()
    val plain = minimax(midgame, plainStats)
    val pruned = alphaBeta(midgame, Int.MinValue, Int.MaxValue, prunedStats)
    assertEquals(pruned.value, plain.value)
    assert(prunedStats.nodes < plainStats.nodes)
  }

  property(
    "alphaBeta root value matches minimax on boards reached by random legal play"
  ) {
    val genMove = Gen.choose(0, 8)
    val genMoves = for {
      count <- Gen.choose(0, 9)
      moves <- Gen.listOfN(count, genMove)
    } yield moves

    forAll(genMoves) { moves =>
      var board = EMPTY_BOARD
      for action <- moves if !terminal(board) do {
        val legal = actions(board)
        if legal.contains(action) then board = result(board, action)
      }
      if terminal(board) then {
        assertEquals(alphaBeta(board).value, utility(board))
        assertEquals(alphaBeta(board).action, None)
      } else {
        val plain = minimax(board)
        val pruned = alphaBeta(board)
        assertEquals(pruned.value, plain.value)
        assertEquals(
          pruned.value,
          reachableValues().get(boardKey(board)).map(_.value).get
        )
      }
      true
    }
  }

  test(
    "depth-limited minimax: horizon evaluation, immediate win and exactness at full depth"
  ) {
    val midgame = parseBoard("X...O....")
    assertEquals(
      depthLimitedMinimax(midgame, 0, evaluate).value,
      evaluate(midgame)
    )
    val winning = parseBoard("XX.OO....")
    assertEquals(depthLimitedMinimax(winning, 1, evaluate).action, Some(2))
    assertEquals(minimax(winning).action, Some(2))

    val values = reachableValues()
    for (_, rv) <- values do {
      val empties = rv.board.count(_.isEmpty)
      if empties <= 6 && !terminal(rv.board) then {
        assertEquals(
          depthLimitedMinimax(rv.board, empties, evaluate).value,
          rv.value * 1000
        )
      }
    }
  }
}
