package fastapitrack

/** A field of a message: is it always there, and which values can it have? */
final case class Field(required: Boolean, values: Set[String])

object Contract:
  type Shape = Map[String, Field]

  /** What can go wrong if one side writes messages of the first shape and the
    * other side reads them with the second one? For a request, the old client
    * writes. For an answer, the new service writes.
    */
  def problems(writer: Shape, reader: Shape): List[String] =
    reader.toList.flatMap: (name, wanted) =>
      val sent = writer.get(name)
      val missing = Option.when(wanted.required && !sent.exists(_.required))(
        s"$name can be missing"
      )
      val strange = sent.toList.flatMap(_.values -- wanted.values)
      missing.toList ++ strange.sorted.map(value => s"$name can be $value")
