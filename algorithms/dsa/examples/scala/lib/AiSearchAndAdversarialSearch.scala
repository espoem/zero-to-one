package dsa

// ---------------------------------------------------------------------------
// Part A: the formal search problem (agent, state, Actions, Result, goal
// test, path cost) solved over a frontier of nodes, CS50 AI Lecture 0 style.
// ---------------------------------------------------------------------------

final case class SearchEdge[S](action: String, to: S, cost: Double)

final case class SearchProblem[S](
    initial: S,
    actions: S => Vector[SearchEdge[S]],
    isGoal: S => Boolean,
    // Contract: `key` must be injective over states (a canonical encoding such
    // as the state itself or "r,c"). A coarse key silently merges distinct
    // states in the frontier/explored sets and can prune the only solution.
    key: S => String
)

final case class SearchOutcome[S](
    actions: Vector[String],
    states: Vector[S],
    cost: Double,
    expansions: Int
)

enum FrontierStrategy:
  case Dfs, Bfs, Greedy, Astar

final case class SearchOptions(
    useExplored: Boolean = true,
    maxExpansions: Int = Int.MaxValue
)

private final class SearchNode[S](
    val state: S,
    var parent: SearchNode[S],
    var action: String,
    var g: Double
)

def search[S](
    problem: SearchProblem[S],
    strategy: FrontierStrategy,
    heuristic: S => Double = (_: S) => 0.0,
    options: SearchOptions = SearchOptions()
): Option[SearchOutcome[S]] =
  val useExplored = options.useExplored
  val maxExpansions = options.maxExpansions
  def score(node: SearchNode[S]): Double =
    strategy match
      case FrontierStrategy.Greedy => heuristic(node.state)
      case FrontierStrategy.Astar  => node.g + heuristic(node.state)
      case _                       => 0.0

  val start = new SearchNode[S](problem.initial, null, null, 0.0)
  val frontier = scala.collection.mutable.ArrayBuffer[SearchNode[S]](start)
  val inFrontier =
    scala.collection.mutable.HashSet[String](problem.key(problem.initial))
  val explored = scala.collection.mutable.HashSet.empty[String]
  var head =
    0 // FIFO read index for BFS: popping the front never shifts the array.
  var expansions = 0

  while head < frontier.length do
    val node: SearchNode[S] = strategy match
      case FrontierStrategy.Dfs =>
        val n = frontier.remove(frontier.length - 1)
        inFrontier -= problem.key(n.state)
        n
      case FrontierStrategy.Bfs =>
        val n = frontier(head)
        head += 1
        inFrontier -= problem.key(n.state)
        n
      case FrontierStrategy.Greedy | FrontierStrategy.Astar =>
        // Greedy best-first and A* remove the minimum-score node; small graphs
        // scan linearly, production code uses a binary heap (Module 06/08).
        var best = head
        var i = head + 1
        while i < frontier.length do
          if score(frontier(i)) < score(frontier(best)) then best = i
          i += 1
        val n = frontier.remove(best)
        inFrontier -= problem.key(n.state)
        n
    expansions += 1

    if problem.isGoal(node.state) then
      val actions = scala.collection.mutable.ArrayBuffer.empty[String]
      val states = scala.collection.mutable.ArrayBuffer.empty[S]
      var cur: SearchNode[S] = node
      while cur != null do
        if cur.action != null then actions += cur.action
        states += cur.state
        cur = cur.parent
      return Some(
        SearchOutcome(
          actions.reverse.toVector,
          states.reverse.toVector,
          node.g,
          expansions
        )
      )

    // maxExpansions bounds expansions of non-goal nodes (a safety cap for
    // the non-termination fixture); reaching a goal is never capped away.
    // A capped search returns None, indistinguishable from "no solution".
    if expansions > maxExpansions then return None

    explored += problem.key(node.state)
    val edges = problem.actions(node.state)
    var edgeIdx = 0
    while edgeIdx < edges.length do
      val edge = edges(edgeIdx)
      val childKey = problem.key(edge.to)
      if !(useExplored && explored.contains(childKey)) then
        val childG = node.g + edge.cost
        var existing: SearchNode[S] = null
        if strategy == FrontierStrategy.Greedy || strategy == FrontierStrategy.Astar
        then
          var k = head
          while k < frontier.length && existing == null do
            if problem.key(frontier(k).state) == childKey then existing = frontier(k)
            k += 1
        if existing != null then
          // Priority frontiers keep the cheapest known path to each frontier
          // state: a strictly cheaper g replaces the queued node (decrease-key).
          if childG < existing.g then
            existing.parent = node
            existing.action = edge.action
            existing.g = childG
        else if !inFrontier.contains(childKey) then
          frontier += new SearchNode[S](edge.to, node, edge.action, childG)
          inFrontier += childKey
      edgeIdx += 1

  None

// Weighted graph fixture: S -> A -> G costs 1 + 1, S -> G direct costs 5,
// S -> B -> G costs 1 + 10. Optimal solution is S-A-G with cost 2.
def weightedProblem(): SearchProblem[String] =
  val edges = Map[String, Vector[SearchEdge[String]]](
    "S" -> Vector(
      SearchEdge("S>A", "A", 1.0),
      SearchEdge("S>B", "B", 1.0),
      SearchEdge("S>G", "G", 5.0)
    ),
    "A" -> Vector(SearchEdge("A>G", "G", 1.0)),
    "B" -> Vector(SearchEdge("B>G", "G", 10.0)),
    "G" -> Vector.empty
  )
  SearchProblem(
    initial = "S",
    actions = s => edges.getOrElse(s, Vector.empty),
    isGoal = s => s == "G",
    key = s => s
  )

// Grid maze over (row, col) states, unit step cost. Neighbour order matches
// the CS50 maze demo (up, down, left, right), which DFS expands in reverse.
type Cell = (Int, Int)

def mazeProblem(rows: Seq[String]): SearchProblem[Cell] =
  // Precondition: a rectangular grid with exactly one 'A' (start) and one
  // 'B' (goal). Malformed input throws instead of fabricating geometry.
  val width = rows.headOption.map(_.length).getOrElse(0)
  if rows.exists(_.length != width) then
    throw new IllegalArgumentException("maze rows must all have equal length")
  var start: Option[Cell] = None
  var goal: Option[Cell] = None
  val walls = scala.collection.mutable.HashSet.empty[String]
  var r = 0
  for row <- rows do
    var c = 0
    while c < row.length do
      row.charAt(c) match
        case 'A' =>
          if start.nonEmpty then
            throw new IllegalArgumentException(
              "maze must have exactly one start point"
            )
          start = Some((r, c))
        case 'B' =>
          if goal.nonEmpty then
            throw new IllegalArgumentException(
              "maze must have exactly one goal"
            )
          goal = Some((r, c))
        case '#' => walls += s"$r,$c"
        case _   => ()
      c += 1
    r += 1
  val startCell = start.getOrElse(
    throw new IllegalArgumentException("maze must have exactly one start point")
  )
  val goalCell = goal.getOrElse(
    throw new IllegalArgumentException("maze must have exactly one goal")
  )
  val height = rows.length
  SearchProblem(
    initial = startCell,
    actions = cell =>
      val (row, col) = cell
      val candidates: Vector[(String, Cell)] = Vector(
        ("up", (row - 1, col)),
        ("down", (row + 1, col)),
        ("left", (row, col - 1)),
        ("right", (row, col + 1))
      )
      candidates.collect {
        case (action, to @ (nr, nc))
            if nr >= 0 && nr < height && nc >= 0 && nc < width &&
              !walls.contains(s"$nr,$nc") =>
          SearchEdge(action, to, 1.0)
      }
    ,
    isGoal = cell => cell == goalCell,
    key = cell => s"${cell._1},${cell._2}"
  )

def manhattan(a: Cell, b: Cell): Int =
  math.abs(a._1 - b._1) + math.abs(a._2 - b._2)

// ---------------------------------------------------------------------------
// Part B: adversarial search on tic-tac-toe (X maximises, O minimises).
// Players(s), Actions(s), Result(s, a), Terminal(s), Utility(s) in {-1,0,1}.
// ---------------------------------------------------------------------------

enum Player:
  case X, O

type Board = IndexedSeq[Option[Player]]

val EMPTY_BOARD: Board = Vector.fill(9)(None)

val LINES: Vector[(Int, Int, Int)] = Vector(
  (0, 1, 2),
  (3, 4, 5),
  (6, 7, 8),
  (0, 3, 6),
  (1, 4, 7),
  (2, 5, 8),
  (0, 4, 8),
  (2, 4, 6)
)

def winner(board: Board): Option[Player] =
  var result: Option[Player] = None
  var i = 0
  while i < LINES.length && result.isEmpty do
    val (a, b, c) = LINES(i)
    val first = board(a)
    if first.nonEmpty && first == board(b) && first == board(c) then result = first
    i += 1
  result

def players(board: Board): Player =
  // Precondition: a legal board reachable under alternating play with X first.
  val xCount = board.count(_ == Some(Player.X))
  val oCount = board.count(_ == Some(Player.O))
  if xCount == oCount then Player.X
  else if xCount == oCount + 1 then Player.O
  else
    throw new IllegalArgumentException(
      "illegal board: mark counts unreachable in alternating play"
    )

def actions(board: Board): Vector[Int] =
  if winner(board).nonEmpty then Vector.empty
  else
    val result = Vector.newBuilder[Int]
    var i = 0
    while i < board.length do
      if board(i).isEmpty then result += i
      i += 1
    result.result()

def result(board: Board, action: Int): Board =
  // Precondition: `action` is a legal move in `actions(board)` (in range, empty cell).
  if action < 0 || action >= board.length then
    throw new IndexOutOfBoundsException(s"action $action is off the board")
  if board(action).nonEmpty then
    throw new IllegalArgumentException(s"cell $action is already occupied")
  board.updated(action, Some(players(board)))

def terminal(board: Board): Boolean =
  winner(board).nonEmpty || board.forall(_.nonEmpty)

def utility(board: Board): Int =
  winner(board) match
    case Some(Player.X) => 1
    case Some(Player.O) => -1
    case None           => 0

def boardKey(board: Board): String =
  board.map(_.map(_.toString).getOrElse(".")).mkString

final case class MinimaxOutcome(value: Int, action: Option[Int])

final class SearchStats(var nodes: Int = 0)

// Plain minimax: Max-Value picks the action maximising Min-Value(Result(s,a)).
def minimax(board: Board, stats: Option[SearchStats] = None): MinimaxOutcome =
  stats match
    case Some(s) => s.nodes += 1
    case None    => ()
  if terminal(board) then MinimaxOutcome(utility(board), None)
  else
    val maximize = players(board) == Player.X
    var bestValue = if maximize then Int.MinValue else Int.MaxValue
    var bestAction: Option[Int] = None
    val legal = actions(board)
    var i = 0
    while i < legal.length do
      val action = legal(i)
      val value = minimax(result(board, action), stats).value
      if (maximize && value > bestValue) || (!maximize && value < bestValue)
      then
        bestValue = value
        bestAction = Some(action)
      i += 1
    MinimaxOutcome(bestValue, bestAction)

def minimax(board: Board, stats: SearchStats): MinimaxOutcome =
  minimax(board, Some(stats))

// Alpha-beta pruning: identical value to minimax, skips subtrees that cannot
// influence the max/min choice once alpha >= beta.
def alphaBeta(
    board: Board,
    alpha: Int = Int.MinValue,
    beta: Int = Int.MaxValue,
    stats: Option[SearchStats] = None
): MinimaxOutcome =
  stats match
    case Some(s) => s.nodes += 1
    case None    => ()
  if terminal(board) then MinimaxOutcome(utility(board), None)
  else
    val maximize = players(board) == Player.X
    var bestValue = if maximize then Int.MinValue else Int.MaxValue
    var bestAction: Option[Int] = None
    var a = alpha
    var b = beta
    val legal = actions(board)
    var i = 0
    var pruned = false
    while i < legal.length && !pruned do
      val action = legal(i)
      val value = alphaBeta(result(board, action), a, b, stats).value
      if (maximize && value > bestValue) || (!maximize && value < bestValue)
      then
        bestValue = value
        bestAction = Some(action)
      if maximize then a = math.max(a, bestValue)
      else b = math.min(b, bestValue)
      if a >= b then pruned = true
      i += 1
    MinimaxOutcome(bestValue, bestAction)

def alphaBeta(
    board: Board,
    alpha: Int,
    beta: Int,
    stats: SearchStats
): MinimaxOutcome =
  alphaBeta(board, alpha, beta, Some(stats))

def alphaBeta(board: Board, stats: SearchStats): MinimaxOutcome =
  alphaBeta(board, Int.MinValue, Int.MaxValue, Some(stats))

final case class ReachableValue(board: Board, value: Int)

// Exact values for every reachable state, minimax with memoisation.
def reachableValues(): Map[String, ReachableValue] =
  val values = scala.collection.mutable.HashMap.empty[String, ReachableValue]
  def solve(board: Board): Int =
    val key = boardKey(board)
    values.get(key) match
      case Some(hit) => hit.value
      case None =>
        val value =
          if terminal(board) then utility(board)
          else
            val childValues = actions(board).map(a => solve(result(board, a)))
            if players(board) == Player.X then childValues.max
            else childValues.min
        values.put(key, ReachableValue(board, value))
        value
  solve(EMPTY_BOARD)
  values.toMap

// Evaluation function for the depth horizon: open lines score geometrically
// (10 per extra mark of one side), terminal states dominate at +-1000.
def evaluate(board: Board): Int =
  if terminal(board) then utility(board) * 1000
  else
    var score = 0
    var lineIdx = 0
    while lineIdx < LINES.length do
      val (a, b, c) = LINES(lineIdx)
      val cells = Vector(board(a), board(b), board(c))
      val xs = cells.count(_ == Some(Player.X))
      val os = cells.count(_ == Some(Player.O))
      if !(xs > 0 && os > 0) then
        if xs > 0 then score += math.pow(10.0, xs.toDouble).toInt
        if os > 0 then score -= math.pow(10.0, os.toDouble).toInt
      lineIdx += 1
    score

def depthLimitedMinimax(
    board: Board,
    depth: Int,
    evaluateFn: Board => Int
): MinimaxOutcome =
  if terminal(board) || depth <= 0 then MinimaxOutcome(evaluateFn(board), None)
  else
    val maximize = players(board) == Player.X
    var bestValue = if maximize then Int.MinValue else Int.MaxValue
    var bestAction: Option[Int] = None
    val legal = actions(board)
    var i = 0
    while i < legal.length do
      val action = legal(i)
      val value =
        depthLimitedMinimax(result(board, action), depth - 1, evaluateFn).value
      if (maximize && value > bestValue) || (!maximize && value < bestValue)
      then
        bestValue = value
        bestAction = Some(action)
      i += 1
    MinimaxOutcome(bestValue, bestAction)
