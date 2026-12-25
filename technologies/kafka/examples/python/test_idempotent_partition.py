from hypothesis import given
from hypothesis import strategies as st

from lib.idempotent_partition import (
    AppendResult,
    IdempotentPartition,
    ProduceBatch,
)


def _batch(
    base_sequence: int, count: int = 1, epoch: int = 0, producer_id: int = 1
) -> ProduceBatch:
    return ProduceBatch(
        producer_id=producer_id,
        epoch=epoch,
        base_sequence=base_sequence,
        count=count,
    )


@given(
    st.lists(st.integers(min_value=1, max_value=4), min_size=1, max_size=12),
    st.lists(st.integers(min_value=0, max_value=4), max_size=12),
)
def test_any_mix_of_retries_leaves_each_record_in_the_log_exactly_once(
    sizes: list[int], retries: list[int]
) -> None:
    partition = IdempotentPartition()
    sent: list[tuple[int, int, int]] = []
    next_sequence = 0
    for index, count in enumerate(sizes):
        result = partition.append(_batch(next_sequence, count))
        assert result.kind == "appended"
        sent.append((next_sequence, count, next_sequence))
        next_sequence += count
        retry_index = len(sent) - 1 - (retries[index] if index < len(retries) else 0)
        if retry_index >= 0:
            base_sequence, retried_count, offset = sent[retry_index]
            assert partition.append(_batch(base_sequence, retried_count)) == AppendResult(
                kind="duplicate", base_offset=offset
            )
    assert [record.sequence for record in partition.log] == list(range(next_sequence))


def test_a_retry_older_than_the_last_five_batches_is_refused_not_recognised_as_a_duplicate() -> (
    None
):
    partition = IdempotentPartition()
    for sequence in range(6):
        partition.append(_batch(sequence))
    assert partition.append(_batch(1)).kind == "duplicate"
    assert partition.append(_batch(0)).kind == "out-of-order-sequence"


def test_a_gap_is_refused_and_a_new_epoch_must_start_at_sequence_zero() -> None:
    partition = IdempotentPartition()
    partition.append(_batch(0))
    assert partition.append(_batch(2)).kind == "out-of-order-sequence"
    assert partition.append(_batch(1, 1, 1)).kind == "out-of-order-sequence"
    assert partition.append(_batch(0, 1, 1)).kind == "appended"
    assert partition.append(_batch(1, 1, 0)).kind == "invalid-producer-epoch"


def test_a_restarted_producer_gets_a_new_producer_id_so_its_resend_is_stored_twice() -> None:
    partition = IdempotentPartition()
    partition.append(_batch(0))
    assert partition.append(_batch(0, producer_id=2)).kind == "appended"
    assert len(partition.log) == 2


def test_sequence_numbers_wrap_to_zero_after_the_largest_int32() -> None:
    partition = IdempotentPartition()
    partition.append(_batch(0x7FFFFFFF))
    assert partition.append(_batch(0)).kind == "appended"
    assert [record.sequence for record in partition.log] == [0x7FFFFFFF, 0]
