"""Tests for refresh tokens."""

from hypothesis import given
from hypothesis import strategies as st

from lib.refresh_tokens import TokenFamily, refresh


@given(st.lists(st.integers(1, 6), max_size=30))
def test_each_token_works_once_and_after_a_reuse_none_works(tokens: list[int]) -> None:
    family = TokenFamily()
    renewed: list[int] = []
    reused = False
    for token in tokens:
        family, result = refresh(family, token)
        if result == "renewed":
            assert not reused
            renewed.append(token)
        reused = reused or result == "reuse"
        assert family.revoked == reused
    assert renewed == list(range(1, len(renewed) + 1))


def test_a_client_that_repeats_a_request_is_signed_out() -> None:
    family, _ = refresh(TokenFamily(), 1)  # the answer with token 2 is lost
    family, result = refresh(family, 1)
    assert result == "reuse"
    assert refresh(family, 2)[1] == "refused"
