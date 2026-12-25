import os
import time
import uuid

import pytest
from confluent_kafka import KafkaError, KafkaException, Message, Producer
from confluent_kafka.admin import AdminClient
from confluent_kafka.cimpl import NewTopic
from hypothesis import given
from hypothesis import strategies as st

from lib.partitioner import (
    crc32_partition,
    murmur2,
    murmur2_partition,
    unsigned_murmur2_partition,
)


def _create_topic(admin: AdminClient, topic: str) -> None:
    futures = admin.create_topics([NewTopic(topic, num_partitions=6)])
    for future in futures.values():
        future.result(timeout=10)


def _produce_keys(bootstrap: str, topic: str, extra_config: dict[str, str]) -> dict[bytes, int]:
    delivered: dict[bytes, int] = {}
    failures: list[str] = []

    def on_delivery(error: KafkaError | None, message: Message[bytes, bytes]) -> None:
        if error is not None:
            failures.append(str(error))
            return
        key = message.key()
        partition = message.partition()
        assert key is not None
        assert partition is not None
        delivered[key] = partition

    producer = Producer({"bootstrap.servers": bootstrap, **extra_config})
    for number in range(24):
        key = f"order-{number}".encode()
        producer.produce(topic, value=key, key=key, callback=on_delivery)
        producer.poll(0)
    deadline = time.monotonic() + 10
    while len(delivered) + len(failures) < 24 and time.monotonic() < deadline:
        producer.poll(0.1)
    assert producer.flush(10) == 0
    assert failures == []
    assert len(delivered) == 24
    return delivered


def test_murmur2_reproduces_the_hash_values_from_the_kafka_test_suite() -> None:
    vectors: list[tuple[str, int]] = [
        ("21", -973932308),
        ("foobar", -790332482),
        ("a-little-bit-long-string", -985981536),
        ("a-little-bit-longer-string", -1486304829),
        ("lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8", -58897971),
        ("abc", 479470107),
    ]
    for key, expected in vectors:
        assert murmur2(key.encode()) == expected, key


@given(st.binary(max_size=20), st.integers(min_value=0, max_value=10))
def test_signed_and_unsigned_murmur2_agree_when_the_partition_count_is_a_power_of_two(
    key: bytes, exponent: int
) -> None:
    partitions = 2**exponent
    assert unsigned_murmur2_partition(key, partitions) == murmur2_partition(key, partitions)


def test_three_client_defaults_send_the_same_key_to_three_different_partitions() -> None:
    key = b"order-9"
    partitions = 6
    chosen = [
        murmur2_partition(key, partitions),
        unsigned_murmur2_partition(key, partitions),
        crc32_partition(key, partitions),
    ]
    assert len(set(chosen)) == 3, f"chosen partitions: {chosen}"


def test_adding_partitions_moves_existing_keys() -> None:
    moved = sum(
        murmur2_partition(f"order-{number}".encode(), 6)
        != murmur2_partition(f"order-{number}".encode(), 8)
        for number in range(1000)
    )
    assert moved > 600, f"{moved} of 1000 keys moved"


@pytest.mark.integration
def test_librdkafka_partitioners_match_the_python_partition_functions() -> None:
    bootstrap = os.environ.get("KAFKA_BOOTSTRAP", "localhost:9092")
    admin = AdminClient({"bootstrap.servers": bootstrap})
    try:
        admin.list_topics(timeout=2)
    except KafkaException as error:
        pytest.skip(
            f"Kafka broker not reachable at {bootstrap} within 2 seconds: {error}"
        )  # reason: no broker running; owner: kafka track
    crc_topic = f"python-partitioner-crc32-{uuid.uuid4().hex}"
    _create_topic(admin, crc_topic)
    crc_delivered = _produce_keys(bootstrap, crc_topic, {})
    for number in range(24):
        key = f"order-{number}".encode()
        assert crc_delivered[key] == crc32_partition(key, 6), key
    murmur_topic = f"python-partitioner-murmur2-{uuid.uuid4().hex}"
    _create_topic(admin, murmur_topic)
    murmur_delivered = _produce_keys(bootstrap, murmur_topic, {"partitioner": "murmur2_random"})
    for number in range(24):
        key = f"order-{number}".encode()
        assert murmur_delivered[key] == murmur2_partition(key, 6), key
