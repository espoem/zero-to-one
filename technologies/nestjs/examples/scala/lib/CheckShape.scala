package nesttrack

/** Data as it arrives from outside. */
enum Json:
  case Null
  case Bool(value: Boolean)
  case Num(value: BigDecimal)
  case Str(value: String)
  case Arr(items: Vector[Json])
  case Obj(fields: Map[String, Json])

enum Shape:
  case Integer(min: Long, max: Long)
  case Text(maxLength: Int)
  case ListOf(item: Shape, maxItems: Int)
  case Record(fields: Map[String, Shape], optional: Set[String] = Set.empty)

object CheckShape:
  /** Returns the paths of all wrong values, or a copy with only the declared
    * fields.
    */
  def apply(shape: Shape, input: Json): Either[Vector[String], Json] =
    check(shape, input, "")

  private def check(
      shape: Shape,
      input: Json,
      path: String
  ): Either[Vector[String], Json] =
    def below(key: String): String = if path.isEmpty then key else s"$path.$key"
    (shape, input) match
      case (Shape.Integer(min, max), Json.Num(n))
          if n.isWhole && n >= min && n <= max =>
        Right(input)
      case (Shape.Text(maxLength), Json.Str(text))
          if text.length <= maxLength =>
        Right(input)
      // Look at the length first: a list with a million items costs nothing.
      case (Shape.ListOf(item, maxItems), Json.Arr(items))
          if items.length <= maxItems =>
        val checked = items.zipWithIndex.map { (value, i) =>
          check(item, value, below(i.toString))
        }
        combine(checked).map(Json.Arr(_))
      case (Shape.Record(fields, optional), Json.Obj(values)) =>
        val present = fields.toVector.filter { (name, _) =>
          values.contains(name) || !optional(name)
        }
        val checked = present.map { (name, field) =>
          check(field, values.getOrElse(name, Json.Null), below(name))
        }
        combine(checked).map(all => Json.Obj(present.map(_._1).zip(all).toMap))
      case _ => Left(Vector(path))

  /** Keeps the errors of all parts and not only the first one. */
  private def combine(
      parts: Vector[Either[Vector[String], Json]]
  ): Either[Vector[String], Vector[Json]] =
    val (errors, values) = parts.partitionMap(identity)
    if errors.isEmpty then Right(values) else Left(errors.flatten)
