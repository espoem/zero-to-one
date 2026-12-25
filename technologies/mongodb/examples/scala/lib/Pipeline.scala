package mongotrack

/** The value of a new field: a number, or a copy of another field. */
enum Source:
  case Number(value: Int)
  case Field(name: String)

/** One stage of an aggregation pipeline. */
enum Stage:
  case Match(fields: Map[String, Value])
  case SetFields(fields: Map[String, Source])
  case Unwind(name: String)
  case Sort(fields: List[(String, Int)])
  case Limit(count: Int)

/** Runs an aggregation pipeline on documents in memory. */
object Pipeline:
  import Stage.*

  type Document = Map[String, Value]

  private def field(document: Document, name: String): Value =
    document.getOrElse(name, Value.Null)

  /** A missing field or an empty array gives no document. */
  private def unwind(document: Document, name: String): List[Document] =
    val items = field(document, name) match
      case Value.Null     => Nil
      case Value.Arr(all) => all
      case single         => List(single)
    items.map(document.updated(name, _))

  private def before(
      fields: List[(String, Int)]
  )(a: Document, b: Document): Boolean =
    fields.iterator
      .map((name, direction) =>
        ValueOrder.compare(field(a, name), field(b, name)) * direction
      )
      .find(_ != 0)
      .exists(_ < 0)

  private def runStage(
      documents: Iterator[Document],
      stage: Stage
  ): Iterator[Document] =
    stage match
      case Match(fields) =>
        documents.filter(d =>
          fields.forall((n, v) => ValueOrder.compare(field(d, n), v) == 0)
        )
      case SetFields(fields) =>
        documents.map(d =>
          d ++ fields.view.mapValues {
            case Source.Number(value) => Value.Int32(value)
            case Source.Field(name)   => field(d, name)
          }
        )
      case Unwind(name) => documents.flatMap(unwind(_, name))
      case Sort(fields) => documents.toList.sortWith(before(fields)).iterator
      case Limit(count) => documents.take(count)

  /** Each stage takes documents one at a time. Only a sort waits for all. */
  def run(
      documents: Iterator[Document],
      pipeline: List[Stage]
  ): List[Document] =
    // invariant: each stage sees exactly the documents that all earlier stages let through
    pipeline.foldLeft(documents)(runStage).toList

  /** True if the filter gives the same answer before and after the stage. */
  private def canPass(filter: Match, stage: Stage): Boolean = stage match
    case Sort(_)           => true
    case SetFields(fields) =>
      fields.keySet.intersect(filter.fields.keySet).isEmpty
    case Unwind(name)        => !filter.fields.contains(name)
    case Match(_) | Limit(_) => false

  /** Moves each filter as far to the front as possible. */
  def optimize(pipeline: List[Stage]): List[Stage] =
    // invariant: result gives the same documents as the stages read so far
    pipeline.foldLeft(List.empty[Stage]) {
      case (result, filter: Match) =>
        val at = result.lastIndexWhere(!canPass(filter, _)) + 1
        result.patch(at, List(filter), 0)
      case (result, stage) => result :+ stage
    }
