package mongotrack

import munit.FunSuite

class RolesSuite extends FunSuite:
  private val roles = Map(
    "orderReader" -> Role(List(Privilege("shop", "orders", Set("find")))),
    "orderWriter" -> Role(
      List(Privilege("shop", "orders", Set("insert"))),
      Set("orderReader")
    ),
    "readAll" -> Role(List(Privilege("", "", Set("find")))),
    "circle" -> Role(Nil, Set("circle", "orderReader"))
  )
  private def can(granted: String*)(action: String, collection: String) =
    allowed(roles, granted.toSet, action, "shop", collection)

  test("without a role nothing is allowed"):
    assert(!can()("find", "orders"))

  test("a role allows only its actions in its place"):
    assert(can("orderReader")("find", "orders"))
    assert(!can("orderReader")("remove", "orders"))
    assert(!can("orderReader")("find", "users"))

  test("a role has the rights of the roles that it inherits"):
    assert(can("orderWriter")("find", "orders"))
    assert(can("circle")("find", "orders"))

  test("a narrow role does not limit a wide one"):
    assert(can("orderReader", "readAll")("find", "users"))
