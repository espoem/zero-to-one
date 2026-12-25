package kafkatrack

/** Counts the keys of one partition and survives the loss of its machine. */
class CountingTask(input: Vector[String]):
  // These two survive a crash, because Kafka stores them.
  private var changelog = Vector.empty[(String, Int)]
  private var committedOffset = 0
  // These three are lost.
  private var store = Map.empty[String, Int]
  private var unsent = Vector.empty[(String, Int)]
  private var position = 0

  def offset: Int = position

  def count(key: String): Int = store.getOrElse(key, 0)

  /** Processes the next record. Returns false at the end of the input. */
  def process(): Boolean =
    if position >= input.length then false
    else
      val key = input(position)
      val next = count(key) + 1
      store = store.updated(key, next)
      unsent = unsent :+ (key, next)
      position += 1
      true

  /** Stores the state changes and the input offset in one transaction. */
  def commit(): Unit =
    changelog = changelog ++ unsent
    unsent = Vector.empty
    committedOffset = position

  /** Starts again on an empty machine: rebuilds the state and goes back to the
    * committed offset.
    */
  def restart(): Unit =
    store = changelog.toMap
    unsent = Vector.empty
    position = committedOffset
