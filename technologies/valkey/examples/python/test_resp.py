import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.resp import Push, Reply, ReplyError, ReplyReader, encode_command, parse_reply


def read(text: str) -> Reply:
    found = parse_reply(text.encode())
    assert found is not None
    return found.value


def encode_reply(value: Reply) -> bytes:
    """The server side of the protocol, for the tests."""
    match value:
        case None:
            return b"_\r\n"
        case bool():
            return b"#t\r\n" if value else b"#f\r\n"
        case int():
            return b":%d\r\n" % value
        case str():
            data = value.encode()
            return b"$%d\r\n%s\r\n" % (len(data), data)
        case list():
            return b"*%d\r\n" % len(value) + b"".join(map(encode_reply, value))
        case _:
            raise TypeError(value)


def test_length_of_a_bulk_string_counts_bytes() -> None:
    assert encode_command("GET", "žluť") == "*2\r\n$3\r\nGET\r\n$6\r\nžluť\r\n".encode()


def test_reads_every_type_of_reply() -> None:
    assert read("+OK\r\n") == "OK"
    assert read("-ERR no\r\n") == ReplyError("ERR no")
    assert read(":9223372036854775807\r\n") == 2**63 - 1
    assert read(",-inf\r\n") == float("-inf")
    assert read("%1\r\n+a\r\n:1\r\n") == {"a": 1}
    assert read("~2\r\n+a\r\n+b\r\n") == {"a", "b"}
    assert read(">2\r\n+message\r\n+hi\r\n") == Push(["message", "hi"])
    with pytest.raises(ValueError, match="unknown type"):
        read("?1\r\n")


def test_missing_value_and_empty_value_are_different() -> None:
    assert read("$-1\r\n") is None
    assert read("$0\r\n\r\n") == ""


replies = st.recursive(
    st.none() | st.booleans() | st.integers(-(2**63), 2**63 - 1) | st.text(),
    lambda inner: st.lists(inner, max_size=4),
    max_leaves=12,
)


@given(st.lists(replies, max_size=5), st.lists(st.integers(1, 9), min_size=1))
def test_replies_survive_any_division_into_pieces(sent: list[Reply], sizes: list[int]) -> None:
    data = b"".join(map(encode_reply, sent))
    reader = ReplyReader()
    seen: list[Reply] = []
    at = turn = 0
    while at < len(data):
        size = sizes[turn % len(sizes)]
        seen += reader.push(data[at : at + size])
        at += size
        turn += 1
    assert seen == sent
