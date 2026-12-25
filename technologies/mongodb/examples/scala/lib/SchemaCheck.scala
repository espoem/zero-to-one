package mongotrack

/** The part of `$jsonSchema` that most collections need: the rules for one
  * value.
  */
final case class Schema(
    bsonType: List[String] = Nil,
    enumeration: Option[List[Value]] = None,
    minimum: Option[Double] = None,
    required: List[String] = Nil,
    properties: Map[String, Schema] = Map.empty,
    additionalProperties: Boolean = true,
    items: Option[Schema] = None,
    maxItems: Option[Int] = None
)

object SchemaCheck:
  import Value.*

  private def typeOf(value: Value): String = value match
    case Null     => "null"
    case _: Bool  => "bool"
    case _: Int32 => "int"
    case _: Int64 => "long"
    case _: Num   => "double"
    case _: Text  => "string"
    case _: Date  => "date"
    case _: Id    => "objectId"
    case _: Arr   => "array"
    case _: Doc   => "object"

  private val numbers = Set("int", "long", "double")

  private def isBelow(value: Value, minimum: Double): Boolean =
    numbers(typeOf(value)) && ValueOrder.compare(value, Num(minimum)) < 0

  /** Returns one message for each rule that the value breaks. An empty list
    * means that it is valid.
    */
  def check(value: Value, schema: Schema, path: String = ""): List[String] =
    val kind = typeOf(value)
    val allowed = schema.bsonType
    val fits = allowed.isEmpty || allowed.contains(kind) ||
      (numbers(kind) && allowed.contains("number"))
    if !fits then
      val name = if path.isEmpty then "document" else path
      List(s"$name: $kind is not ${allowed.mkString(" or ")}")
    else
      val own =
        schema.enumeration
          .filterNot(_.contains(value))
          .map(_ => s"$path: not in the list") ++
          schema.minimum.filter(isBelow(value, _)).map(m => s"$path: below $m")
      own.toList ++ (value match
        case Arr(items)    => checkItems(items, schema, path)
        case document: Doc =>
          checkFields(document, schema, if path.isEmpty then "" else s"$path.")
        case _ => Nil)

  private def checkItems(
      items: List[Value],
      schema: Schema,
      path: String
  ): List[String] =
    val tooMany = schema.maxItems
      .filter(items.size > _)
      .map(n => s"$path: more than $n items")
    tooMany.toList ++ schema.items.toList.flatMap(rule =>
      items.zipWithIndex.flatMap((item, i) => check(item, rule, s"$path.$i"))
    )

  private def checkFields(
      document: Doc,
      schema: Schema,
      prefix: String
  ): List[String] =
    val names = document.fields.map(_(0)).toSet
    val missing =
      schema.required.filterNot(names).map(name => s"$prefix$name: missing")
    // invariant: the messages follow the order of the fields in the document
    missing ++ document.fields.flatMap: (name, value) =>
      schema.properties.get(name) match
        case Some(rule) => check(value, rule, prefix + name)
        case None if schema.additionalProperties => Nil
        case None => List(s"$prefix$name: unknown field")
