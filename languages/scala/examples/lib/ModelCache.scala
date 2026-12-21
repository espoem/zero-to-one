package scalafp.lib

enum CacheOp:
  case Put(k: Int, v: String)
  case Delete(k: Int)
  case Get(k: Int)

object CacheModel:
  def step(
      state: Map[Int, String],
      op: CacheOp
  ): (Map[Int, String], Option[Option[String]]) =
    op match
      case CacheOp.Put(k, v) => (state.updated(k, v), None)
      case CacheOp.Delete(k) => (state - k, None)
      case CacheOp.Get(k)    => (state, Some(state.get(k)))

  def run(
      initial: Map[Int, String],
      ops: List[CacheOp]
  ): (Map[Int, String], List[Option[String]]) =
    val (finalState, reversed) =
      ops.foldLeft((initial, List.empty[Option[String]])):
        case ((state, observed), op) =>
          val (next, result) = step(state, op)
          (next, result.fold(observed)(_ :: observed))
    (finalState, reversed.reverse)
