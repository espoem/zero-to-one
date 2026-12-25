"""Tests for the inverted index."""

from hypothesis import given
from hypothesis import strategies as st

from lib.text_index import TextIndex, analyze


def ids(texts: dict[str, str], query: str) -> list[str]:
    return [hit.id for hit in TextIndex(texts).search(query, 10)]


def test_text_becomes_words_without_case_and_punctuation() -> None:
    assert analyze("Red RUNNING-shoes, čt. 42!") == ["red", "running", "shoes", "čt", "42"]


def test_another_form_of_a_word_is_not_found_without_a_language_analyzer() -> None:
    assert ids({"a": "one shoe", "b": "two shoes"}, "shoes") == ["b"]


def test_a_rare_word_counts_more_than_a_frequent_one() -> None:
    texts = {"a": "red shoes", "b": "blue shoes", "c": "green shoes", "d": "red lamp"}
    assert ids(texts, "blue shoes")[0] == "b"


def test_a_short_text_wins_if_both_contain_the_word_once() -> None:
    texts = {"long": "a lamp for the desk in your office", "short": "desk lamp"}
    assert ids(texts, "lamp") == ["short", "long"]


WORDS = st.sampled_from(["red", "blue", "shoe", "lamp", "desk"])
TEXTS = st.lists(st.lists(WORDS, min_size=1, max_size=6).map(" ".join), min_size=1, max_size=9)


@given(TEXTS, WORDS)
def test_the_index_finds_the_same_documents_as_a_look_at_every_text(
    texts: list[str], word: str
) -> None:
    named = {str(n): text for n, text in enumerate(texts)}
    assert set(ids(named, word)) == {id_ for id_, text in named.items() if word in text}
