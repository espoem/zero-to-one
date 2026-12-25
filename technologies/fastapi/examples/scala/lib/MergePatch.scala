package fastapitrack

enum Json:
  case Null
  case Num(value: Int)
  case Arr(items: List[Json])
  case Obj(fields: Map[String, Json])

object MergePatch:
  import Json.*

  /** Applies a change to a document (RFC 7396). `Null` removes a field, a
    * missing field stays.
    */
  def merge(target: Option[Json], patch: Json): Json = patch match
    case Obj(changes) =>
      val start = target match
        case Some(Obj(fields)) => fields
        case _                 => Map.empty[String, Json]
      Obj(changes.foldLeft(start) {
        case (fields, (name, Null))  => fields - name
        case (fields, (name, value)) =>
          fields.updated(name, merge(fields.get(name), value))
      })
    case value => value

  /** Finds the smallest change that makes `after` out of `before`. */
  def create(before: Obj, after: Obj): Obj =
    val removed = (before.fields.keySet -- after.fields.keySet).map(_ -> Null)
    val changed = after.fields.flatMap { (name, value) =>
      (before.fields.get(name), value) match
        case (Some(old: Obj), now: Obj) =>
          Some(create(old, now)).filter(_.fields.nonEmpty).map(name -> _)
        case (old, now) => Option.unless(old.contains(now))(name -> now)
    }
    Obj(removed.toMap ++ changed)
