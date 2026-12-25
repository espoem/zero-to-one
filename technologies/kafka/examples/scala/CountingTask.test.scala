package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CountingTaskSuite extends ScalaCheckSuite:
  test("a restart neither loses nor repeats a count") {
    val task = new CountingTask(Vector("Brno", "Praha", "Brno"))
    task.process()
    task.commit()
    task.process()
    task.process()
    assertEquals(task.count("Brno"), 2)
    task.restart()
    assertEquals(task.offset, 1)
    assertEquals(task.count("Brno"), 1)
    while task.process() do ()
    assertEquals(task.count("Brno"), 2)
    assertEquals(task.count("Praha"), 1)
  }

  private val action = Gen.oneOf("process", "process", "commit", "restart")

  property("the state always matches the records before the current offset") {
    forAll(Gen.listOf(Gen.oneOf("a", "b")), Gen.listOf(action)) {
      (rawInput, actions) =>
        val input = rawInput.toVector
        val task = new CountingTask(input)
        for name <- actions do
          name match
            case "process" => task.process()
            case "commit"  => task.commit()
            case "restart" => task.restart()
          val done = input.take(task.offset)
          for key <- Vector("a", "b") do
            assertEquals(task.count(key), done.count(_ == key))
    }
  }
