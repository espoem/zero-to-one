"""Tests for the order of the stages in a pipeline."""

from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import Document, Value
from lib.pipeline import Limit, Match, Set, Sort, Stage, Unwind, optimize, run

ORDERS: list[Document] = [
    {"_id": 1, "city": "Brno", "items": ["shoe", "lamp"]},
    {"_id": 2, "city": "Praha", "items": []},
    {"_id": 3, "city": "Brno", "items": ["lamp"]},
    {"_id": 4, "city": "Brno"},
]
BRNO = Match({"city": "Brno"})


def ids(*pipeline: Stage) -> list[Value]:
    return [document["_id"] for document in run(ORDERS, pipeline)]


def test_unwind_drops_documents_with_an_empty_or_missing_array() -> None:
    assert ids(Unwind("items")) == [1, 1, 3]


def test_a_limit_before_a_filter_gives_another_result_than_after_it() -> None:
    assert ids(Limit(2), BRNO) == [1]
    assert ids(BRNO, Limit(2)) == [1, 3]
    assert optimize([Limit(2), BRNO]) == [Limit(2), BRNO]


def test_a_filter_moves_before_the_sort_but_not_before_the_stage_that_creates_its_field() -> None:
    sort, place, by_place = Sort({"_id": 1}), Set({"place": "$city"}), Match({"place": "Brno"})
    assert optimize([place, sort, by_place]) == [place, by_place, sort]


def test_a_pipeline_without_a_sort_stops_reading_when_the_limit_is_reached() -> None:
    source = iter(ORDERS)
    run(source, [BRNO, Limit(1)])
    assert len(list(source)) == 3


NAMES = st.sampled_from("abc")
SMALL = st.integers(0, 2)
DOCUMENTS = st.lists(st.dictionaries(NAMES, SMALL | st.lists(SMALL, max_size=3)))
STAGES = st.one_of(
    st.builds(Match, st.dictionaries(NAMES, SMALL, max_size=2)),
    st.builds(Set, st.dictionaries(NAMES, SMALL | NAMES.map("${}".format), max_size=2)),
    st.builds(Unwind, NAMES),
    st.builds(Sort, st.dictionaries(NAMES, st.sampled_from([1, -1]), min_size=1, max_size=2)),
    st.builds(Limit, st.integers(1, 5)),
)


@given(DOCUMENTS, st.lists(STAGES, max_size=6))
def test_an_optimized_pipeline_gives_the_same_documents_in_the_same_order(
    documents: list[Document], pipeline: list[Stage]
) -> None:
    assert run(documents, optimize(pipeline)) == run(documents, pipeline)
