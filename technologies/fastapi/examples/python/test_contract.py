"""Tests for the comparison of two message shapes."""

from hypothesis import given
from hypothesis import strategies as st

from lib.contract import Field, Shape, problems

values = st.frozensets(st.sampled_from("123"), min_size=1)
shapes = st.dictionaries(st.sampled_from("abc"), st.builds(Field, st.booleans(), values))


def messages(shape: Shape) -> list[dict[str, str]]:
    """All messages that a writer of this shape can send."""
    everything: list[dict[str, str]] = [{}]
    for name, field in shape.items():
        longer = [message | {name: value} for message in everything for value in field.values]
        everything = longer if field.required else everything + longer
    return everything


def reads(shape: Shape, message: dict[str, str]) -> bool:
    return all(
        message[name] in field.values if name in message else not field.required
        for name, field in shape.items()
    )


@given(shapes, shapes)
def test_there_are_no_problems_exactly_if_the_reader_understands_every_message(
    writer: Shape, reader: Shape
) -> None:
    understood = all(reads(reader, message) for message in messages(writer))
    assert (problems(writer, reader) == []) == understood


def test_the_same_change_can_be_harmless_in_an_answer_and_a_break_in_a_request() -> None:
    old = {"title": Field(True, frozenset({"string"}))}
    new = old | {"tag": Field(True, frozenset({"string"}))}
    assert problems(new, old) == []  # the answer has one more field
    assert problems(old, new) == ["tag can be missing"]  # the request needs one more
