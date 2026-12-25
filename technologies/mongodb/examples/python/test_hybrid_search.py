"""Tests for vectors and for joined result lists."""

from hypothesis import given
from hypothesis import strategies as st

from lib.hybrid_search import nearest, rank_fusion, recall, similarity


def test_the_similarity_depends_on_the_direction_and_not_on_the_length() -> None:
    assert similarity([1, 0], [5, 0]) == 1
    assert similarity([1, 0], [0, 3]) == 0.5
    assert similarity([1, 0], [-2, 0]) == 0


def test_a_filter_after_the_search_can_leave_too_few_results() -> None:
    vectors = {"shoe1": [1.0, 0.0], "shoe2": [0.9, 0.1], "lamp": [0.0, 1.0]}
    assert "lamp" not in [hit.id for hit in nearest(vectors, [1, 0], 2)]
    assert nearest({"lamp": [0, 1]}, [1, 0], 2)[0].id == "lamp"


def test_the_recall_is_the_part_of_the_right_results_that_was_found() -> None:
    assert recall(["a", "b", "x"], ["a", "b", "c", "d"]) == 0.5


def test_a_document_that_is_good_in_both_lists_beats_the_winner_of_one_list() -> None:
    lists = {"words": ["a", "both", "c"], "meaning": ["x", "both", "z"]}
    assert rank_fusion(lists)[0].id == "both"


def test_a_weight_changes_the_influence_of_a_list() -> None:
    lists = {"words": ["a", "b"], "meaning": ["b", "a"]}
    assert rank_fusion(lists, {"words": 2})[0].id == "a"
    assert rank_fusion(lists, {"meaning": 2})[0].id == "b"


LISTS = st.lists(st.sampled_from("abcde"), unique=True)


@given(LISTS, LISTS)
def test_every_document_of_the_lists_is_in_the_result_once(
    words: list[str], meaning: list[str]
) -> None:
    fused = [hit.id for hit in rank_fusion({"words": words, "meaning": meaning})]
    assert sorted(fused) == sorted({*words, *meaning})
