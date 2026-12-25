package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RouteTreeSuite extends ScalaCheckSuite:
  private def patterns(max: Int) =
    Gen.choose(0, max).flatMap(Gen.listOfN(_, Gen.oneOf("a", "b", "{id}")))
  private val method = Gen.oneOf("GET", "PUT")
  private val route =
    for
      own <- method
      path <- patterns(2)
    yield Route(own, path)
  private val inner =
    for
      prefix <- patterns(1)
      children <- Gen.choose(0, 4).flatMap(Gen.listOfN(_, route))
    yield Router(prefix, children)
  private val tree = Gen
    .choose(0, 5)
    .flatMap(Gen.listOfN(_, Gen.oneOf(route, inner)))
    .map(Router(Nil, _))
  private val path =
    Gen.choose(0, 3).flatMap(Gen.listOfN(_, Gen.oneOf("a", "b", "c")))

  /** All routes with their complete paths, in the order of the code. */
  private def flatten(node: RouteNode): List[Route] = node match
    case route: Route             => List(route)
    case Router(prefix, children) =>
      children.flatMap(flatten).map(one => one.copy(path = prefix ++ one.path))

  property("the search in the tree gives the same answer as in the flat list"):
    forAll(tree, method, path) { (tree, wanted, path) =>
      val same = flatten(tree).filter { one =>
        one.path.size == path.size &&
        one.path.zip(path).forall((part, own) => part == "{id}" || part == own)
      }
      val expected = same
        .find(_.method == wanted)
        .map(_.method -> 200)
        .orElse(same.headOption.map(_.method -> 405))
      val found = RouteTree.find(tree, wanted, path)
      assertEquals(found.map(one => one.route.method -> one.status), expected)
    }

  test("a fixed path behind a parameter is never reached"):
    val byId = Route("GET", List("documents", "{id}"))
    val latest = Route("GET", List("documents", "latest"))
    def find(routes: Route*) =
      RouteTree.find(
        Router(Nil, routes.toList),
        "GET",
        List("documents", "latest")
      )
    assertEquals(find(byId, latest), Some(Found(byId, 200)))
    assertEquals(find(latest, byId), Some(Found(latest, 200)))
