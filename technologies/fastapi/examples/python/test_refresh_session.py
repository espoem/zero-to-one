"""Tests for the exchange of refresh tokens."""

from hypothesis import given
from hypothesis import strategies as st

from lib.refresh_session import Session, refresh

GRACE = 2


@given(st.lists(st.tuples(st.integers(0, 3), st.integers(0, 4))))
def test_no_token_works_at_two_moments_further_apart_than_the_grace_time(
    steps: list[tuple[int, int]],
) -> None:
    session = Session(0)
    now = 0
    first_use: dict[int, int] = {}
    for back, wait in steps:
        now += wait
        used = max(1, session.newest - back)
        was_revoked = session.revoked
        session, following = refresh(session, used, now, GRACE)
        if following is None:
            assert session.revoked
        else:
            assert not was_revoked
            assert now - first_use.setdefault(used, now) <= GRACE


def test_a_lost_answer_can_be_repeated_but_a_stolen_old_token_ends_the_session() -> None:
    session, _ = refresh(Session(0), 1, 10, GRACE)
    assert refresh(session, 1, 11, GRACE)[1] == 2
    revoked, following = refresh(session, 1, 20, GRACE)
    assert following is None
    assert refresh(revoked, 2, 21, GRACE)[1] is None
