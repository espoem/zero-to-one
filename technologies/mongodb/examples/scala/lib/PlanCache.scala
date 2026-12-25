package mongotrack

/** A plan and the number of steps that it is expected to need. */
final case class PlanEntry(plan: String, works: Int, active: Boolean = false)

enum How:
  case Planned, Cached, Replanned

/** The result of one query. The steps include those of plans that were stopped.
  */
final case class PlanRun(plan: String, how: How, steps: Int)

/** Remembers one plan for each query shape. A cached plan is given up after
  * `ratio` times the expected steps.
  */
final class PlanCache(ratio: Int = 10):
  private var entries = Map.empty[String, PlanEntry]

  def entry(shape: String): Option[PlanEntry] = entries.get(shape)

  /** Creating or dropping an index and a restart empty the cache. */
  def clear(shape: String): Unit = entries -= shape

  /** `works` holds the steps that each possible plan needs with the present
    * values.
    */
  def run(shape: String, works: Map[String, Int]): PlanRun =
    entries.get(shape).filter(_.active) match
      case None => plan(shape, works, wasted = 0)
      case Some(old) if works(old.plan) <= ratio * old.works =>
        PlanRun(old.plan, How.Cached, works(old.plan))
      case Some(old) =>
        entries = entries.updated(shape, old.copy(active = false))
        plan(shape, works, wasted = ratio * old.works)

  /** All plans run side by side, one step each, until the first one is done. */
  private def plan(
      shape: String,
      works: Map[String, Int],
      wasted: Int
  ): PlanRun =
    val (best, needed) = works.minBy(_(1))
    remember(shape, PlanEntry(best, needed))
    val how = if wasted > 0 then How.Replanned else How.Planned
    PlanRun(best, how, wasted + works.size * needed)

  private def remember(shape: String, fresh: PlanEntry): Unit =
    // invariant: an active plan has needed no more steps than an earlier query allowed
    val next = entries.get(shape) match
      case None                                  => fresh
      case Some(old) if fresh.works <= old.works => fresh.copy(active = true)
      case Some(old) => old.copy(works = old.works * 2)
    entries = entries.updated(shape, next)
