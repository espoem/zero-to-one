"""Tests for the check of unknown data."""

from hypothesis import given
from hypothesis import strategies as st

from lib.check_shape import Integer, ListOf, Record, Shape, Text, check_shape

NAMES = st.sampled_from("abc")
LEAVES: st.SearchStrategy[Shape] = st.one_of(
    st.builds(Integer, st.integers(0, 3), st.integers(3, 9)),
    st.builds(Text, st.integers(0, 3)),
)


def grow(inner: st.SearchStrategy[Shape]) -> st.SearchStrategy[Shape]:
    return st.one_of(
        st.builds(ListOf, inner, st.integers(0, 3)),
        st.builds(
            Record, st.dictionaries(NAMES, inner, max_size=3), st.frozensets(NAMES, max_size=3)
        ),
    )


SHAPES = st.recursive(LEAVES, grow, max_leaves=8)


@st.composite
def values(draw: st.DrawFn, part: Shape, path: tuple[str, ...] = ()) -> tuple[object, list[str]]:
    """A value and the places where it is wrong on purpose."""
    if draw(st.integers(0, 9)) == 0:
        return draw(st.sampled_from([None, True, 1.5, 99, "long text"])), [".".join(path)]
    match part:
        case Integer():
            return draw(st.integers(part.min, part.max)), []
        case Text():
            return draw(st.text(max_size=part.max_length)), []
        case ListOf():
            size = draw(st.integers(0, part.max_items))
            pairs = [draw(values(part.item, (*path, str(i)))) for i in range(size)]
            return [value for value, _ in pairs], [e for _, errors in pairs for e in errors]
        case Record():
            record: dict[str, object] = {}
            wrong: list[str] = []
            for name, inner in part.fields.items():
                if name in part.optional and draw(st.booleans()):
                    continue
                record[name], errors = draw(values(inner, (*path, name)))
                wrong += errors
            return record, wrong


@given(st.data(), SHAPES)
def test_exactly_the_wrong_places_are_reported(data: st.DataObject, shape: Shape) -> None:
    value, wrong = data.draw(values(shape))
    copy, errors = check_shape(shape, value)
    assert sorted(errors) == sorted(wrong)
    if not wrong:
        assert copy == value


BOOKING = Record(
    {
        "people": Integer(1, 9),
        "guests": ListOf(Record({"name": Text(5)}), 3),
    },
    frozenset({"guests"}),
)


def test_unknown_fields_do_not_get_into_the_copy() -> None:
    assert check_shape(BOOKING, {"people": 2, "paid": True}) == ({"people": 2}, [])


def test_a_list_that_is_too_long_is_reported_once() -> None:
    _, errors = check_shape(BOOKING, {"people": 2, "guests": [None] * 1_000_000})
    assert errors == ["guests"]
