package mongotrack

/** One operator of an update, with the path that it changes. */
enum Change:
  case Set(path: String, value: Value)
  case Unset(path: String)
  case Inc(path: String, amount: Int)
  case Push(path: String, value: Value)
  case AddToSet(path: String, value: Value)

  def path: String

/** Applies update operators to one document. */
object DocumentUpdate:
  import Value.*

  /** Two operators must not touch the same path, and none may touch a part of
    * another's path.
    */
  private def checkConflicts(paths: List[String]): Unit =
    val sorted = paths.map(_ + ".").sorted
    for
      (shorter, longer) <- sorted.zip(sorted.drop(1))
      if longer.startsWith(shorter)
    do
      throw IllegalArgumentException(
        s"Updating the path '${longer.init}' would create a conflict"
      )

  private def put(fields: List[(String, Value)], name: String, value: Value) =
    if fields.exists(_(0) == name) then
      fields.map(f => if f(0) == name then (name, value) else f)
    else fields :+ (name, value)

  /** Changes the value under a path. Missing documents on the way are created.
    */
  private def modify(at: Value, parts: List[String])(
      change: Option[Value] => Value
  ): Value =
    (at, parts) match
      case (Doc(fields), name :: rest) =>
        val old = fields.collectFirst { case (`name`, value) => value }
        // invariant: only the value under `name` changes; all other fields keep their place
        val next = if rest.isEmpty then change(old)
        else modify(old.getOrElse(Doc(Nil)), rest)(change)
        Doc(put(fields, name, next))
      case (Arr(items), index :: rest)
          if index.toIntOption.exists(items.indices.contains) =>
        val old = items(index.toInt)
        Arr(
          items.updated(
            index.toInt,
            if rest.isEmpty then change(Some(old))
            else modify(old, rest)(change)
          )
        )
      case (other, name :: _) =>
        throw IllegalArgumentException(
          s"Cannot create field '$name' in element $other"
        )
      case (_, Nil) => change(Some(at))

  private def remove(at: Value, parts: List[String]): Value = (at, parts) match
    case (Doc(fields), name :: Nil)  => Doc(fields.filterNot(_(0) == name))
    case (Doc(fields), name :: rest) =>
      Doc(
        fields.map((n, v) => if n == name then (n, remove(v, rest)) else (n, v))
      )
    case _ => at

  private def append(
      old: Option[Value],
      value: Value,
      onlyIfNew: Boolean
  ): Value = old match
    case None => Arr(List(value))
    case Some(Arr(items))
        if onlyIfNew && items.exists(ValueOrder.compare(_, value) == 0) =>
      Arr(items)
    case Some(Arr(items)) => Arr(items :+ value)
    case Some(_) => throw IllegalArgumentException("The field must be an array")

  /** Returns the changed document. The old one never changes. */
  def applyUpdate(document: Doc, changes: Change*): Doc =
    checkConflicts(changes.map(_.path).toList)
    val result = changes.foldLeft[Value](document) { (doc, change) =>
      val parts = change.path.split('.').toList
      change match
        case Change.Set(_, value)  => modify(doc, parts)(_ => value)
        case Change.Unset(_)       => remove(doc, parts)
        case Change.Push(_, value) =>
          modify(doc, parts)(append(_, value, onlyIfNew = false))
        case Change.AddToSet(_, value) =>
          modify(doc, parts)(append(_, value, onlyIfNew = true))
        case Change.Inc(path, amount) =>
          modify(doc, parts) {
            case None             => Int32(amount)
            case Some(Int32(old)) => Int32(old + amount)
            case Some(_)          =>
              throw IllegalArgumentException(s"Cannot apply $$inc to '$path'")
          }
    }
    result match
      case doc: Doc => doc
      case other    => throw IllegalStateException(s"$other is not a document")
