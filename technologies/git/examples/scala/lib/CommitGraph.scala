package gittrack

import scala.annotation.tailrec

type CommitGraph = Map[String, Seq[String]]

object CommitGraph:

  /** The commit itself and everything that its parents reach. */
  def ancestors(graph: CommitGraph, commit: String): Set[String] =
    @tailrec
    def walk(pending: List[String], seen: Set[String]): Set[String] = pending match
      case Nil                        => seen
      case next :: rest if seen(next) => walk(rest, seen)
      case next :: rest => walk(graph.getOrElse(next, Nil).toList ++ rest, seen + next)
    walk(List(commit), Set.empty)

  /** The common ancestors that no other common ancestor has as an ancestor. */
  def mergeBases(graph: CommitGraph, left: String, right: String): Seq[String] =
    val common = ancestors(graph, left) & ancestors(graph, right)
    val covered = common.flatMap(graph.getOrElse(_, Nil)).flatMap(ancestors(graph, _))
    (common -- covered).toSeq.sorted

  /** The first bad commit and the number of tests that were needed. */
  def bisect(graph: CommitGraph, good: String, bad: String)(
      isBad: String => Boolean
  ): (String, Int) =
    @tailrec
    def narrow(suspects: Set[String], tests: Int): (String, Int) =
      if suspects.size <= 1 then (suspects.headOption.getOrElse(bad), tests)
      else
        val middle = suspects.toSeq.sorted.maxBy { commit =>
          val below = (ancestors(graph, commit) & suspects).size
          below.min(suspects.size - below)
        }
        val below = ancestors(graph, middle)
        narrow(if isBad(middle) then suspects & below else suspects -- below, tests + 1)
    narrow(ancestors(graph, bad) -- ancestors(graph, good), 0)
