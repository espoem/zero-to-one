package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class JobLeaseSuite extends ScalaCheckSuite:
  private val steps = Gen.listOf(
    Gen.zip(
      Gen.choose(0, 4),
      Gen.oneOf("claim", "finish", "postpone"),
      Gen.choose(0, 5)
    )
  )

  property("only the newest worker finishes a job, and no lease is broken"):
    forAll(steps): history =>
      history.foldLeft((0, JobLease(0))):
        case ((time, job), (pause, kind, worker)) =>
          val now = time + pause
          val next = kind match
            case "claim"  => job.claim(now, 3, 4)
            case "finish" => job.finish(worker)
            case _        => job.postpone(worker, now + 3)
          if kind == "claim" then assert(next.isEmpty || now >= job.freeAt)
          else
            assertEquals(
              next.isDefined,
              job.state == JobState.Open && worker == job.attempt
            )
          val after = next.getOrElse(job)
          assert(after.attempt <= 4)
          if job.state != JobState.Open then assertEquals(after, job)
          (now, after)
      ()

  test("a job whose workers all disappear fails after the last attempt"):
    val job = List(0, 10, 20).foldLeft(JobLease(0)): (job, now) =>
      job.claim(now, 10, 3).getOrElse(job)
    assertEquals(job, JobLease(30, attempt = 3))
    assertEquals(job.claim(29, 10, 3), None)
    assertEquals(job.claim(30, 10, 3).map(_.state), Some(JobState.Failed))
