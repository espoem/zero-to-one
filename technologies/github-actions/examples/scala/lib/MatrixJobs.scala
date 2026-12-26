package githubactions

object MatrixJobs:

  type Job = Map[String, String]

  /** All combinations of the axes, then the exclude rules, then the include
    * entries.
    */
  def matrixJobs(
      axes: Seq[(String, Seq[String])] = Nil,
      exclude: Seq[Job] = Nil,
      include: Seq[Job] = Nil
  ): Seq[Job] =
    val names = axes.map(_._1).toSet
    val start = if axes.isEmpty then Nil else Seq(Map.empty[String, String])
    val original = axes
      .foldLeft[Seq[Job]](start) { case (jobs, (name, values)) =>
        for job <- jobs; value <- values yield job + (name -> value)
      }
      .filterNot(job => exclude.exists(_.toSet.subsetOf(job.toSet)))

    def fits(job: Job, extra: Job): Boolean =
      extra.view.filterKeys(names).toSet.subsetOf(job.toSet)

    val extended =
      original.map(job => include.filter(fits(job, _)).foldLeft(job)(_ ++ _))
    extended ++ include.filterNot(extra => original.exists(fits(_, extra)))
