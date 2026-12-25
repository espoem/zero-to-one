import binascii
from collections import Counter

from hypothesis import given
from hypothesis import strategies as st

from lib.key_slot import SLOTS, crc16, hash_tag, key_slot


def test_the_checksum_and_the_slots_match_the_specification() -> None:
    assert crc16(b"123456789") == 0x31C3
    assert [key_slot(key) for key in ("foo", "bar", "")] == [12_182, 5061, 0]


@given(st.binary())
def test_the_checksum_equals_the_one_of_the_standard_library(data: bytes) -> None:
    assert crc16(data) == binascii.crc_hqx(data, 0)


def test_keys_with_the_same_tag_share_a_slot_and_an_empty_tag_does_not_count() -> None:
    assert key_slot("{user1}:cart") == key_slot("{user1}:profile")
    assert hash_tag("a{b}{c}") == "b", "only the first tag counts"
    assert hash_tag("a{}{c}") == "a{}{c}", "an empty tag means the whole key"
    assert hash_tag("a{b") == "a{b"
    assert hash_tag("{{b}}") == "{b"


def test_user_keys_spread_evenly_over_three_servers() -> None:
    counts = Counter(key_slot(f"user:{i}") * 3 // SLOTS for i in range(30_000))
    assert all(abs(count - 10_000) < 400 for count in counts.values())
