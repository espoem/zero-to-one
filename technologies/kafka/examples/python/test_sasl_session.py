from lib.sasl_session import Login, SaslSession


def test_without_a_limit_a_session_with_a_password_never_ends() -> None:
    session = SaslSession(Login(principal="anna", at=0), 0)
    assert session.request(1_000_000) is True


def test_a_session_ends_at_the_limit_or_at_the_end_of_the_token_whichever_is_first() -> None:
    by_limit = SaslSession(Login(principal="anna", at=100, credential_ends=500), 50)
    assert by_limit.request(150) is True
    assert by_limit.request(151) is False
    by_token = SaslSession(Login(principal="anna", at=100, credential_ends=120), 50)
    assert by_token.request(121) is False
    assert by_token.login_again(Login(principal="anna", at=121)) is False, "already closed"


def test_a_new_login_extends_the_session_but_cannot_change_the_user() -> None:
    session = SaslSession(Login(principal="anna", at=0), 50)
    assert session.login_again(Login(principal="anna", at=40)) is True
    assert session.request(90) is True
    assert session.login_again(Login(principal="boris", at=90)) is False
    assert session.request(90) is False
