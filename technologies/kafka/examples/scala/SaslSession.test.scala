package kafkatrack

class SaslSessionSuite extends munit.FunSuite:
  test("without a limit, a session with a password never ends") {
    val session = new SaslSession(Login("anna", 0), 0)
    assertEquals(session.request(1_000_000), true)
  }

  test(
    "a session ends at the limit or at the end of the token, whichever is first"
  ) {
    val byLimit = new SaslSession(
      Login("anna", 100, credentialEnds = 500),
      50
    )
    assertEquals(byLimit.request(150), true)
    assertEquals(byLimit.request(151), false)
    val byToken = new SaslSession(
      Login("anna", 100, credentialEnds = 120),
      50
    )
    assertEquals(byToken.request(121), false)
    assertEquals(
      byToken.loginAgain(Login("anna", 121)),
      false,
      "already closed"
    )
  }

  test("a new login extends the session but cannot change the user") {
    val session = new SaslSession(Login("anna", 0), 50)
    assertEquals(session.loginAgain(Login("anna", 40)), true)
    assertEquals(session.request(90), true)
    assertEquals(session.loginAgain(Login("boris", 90)), false)
    assertEquals(session.request(90), false)
  }
