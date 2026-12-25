import os
import uuid

import pytest
from confluent_kafka import Consumer, Producer
from confluent_kafka.admin import AdminClient
from confluent_kafka.cimpl import NewTopic

from lib.transactional_copy import copy_times_ten


def _read(bootstrap: str, topic: str, isolation: str) -> list[int]:
    consumer = Consumer(
        {
            "bootstrap.servers": bootstrap,
            "group.id": f"reader-{uuid.uuid4()}",
            "auto.offset.reset": "earliest",
            "enable.auto.commit": False,
            "isolation.level": isolation,
        }
    )
    values: list[int] = []
    try:
        consumer.subscribe([topic])
        while messages := consumer.consume(num_messages=100, timeout=5):
            for message in messages:
                assert message.error() is None
                value = message.value()
                assert value is not None
                values.append(int(value))
    finally:
        consumer.close()
    return values


@pytest.mark.integration
def test_a_crash_before_the_commit_does_not_duplicate_committed_output() -> None:
    bootstrap = os.environ.get("KAFKA_BOOTSTRAP", "localhost:9092")
    admin = AdminClient({"bootstrap.servers": bootstrap, "socket.timeout.ms": 2000})
    try:
        admin.list_topics(timeout=2)
    except Exception:
        pytest.skip(f"Kafka not reachable on {bootstrap}")
    run = uuid.uuid4().hex[:8]
    source, target, group = f"copy-in-{run}", f"copy-out-{run}", f"copy-{run}"
    for future in admin.create_topics(
        [NewTopic(name, num_partitions=1) for name in (source, target)]
    ).values():
        future.result(timeout=10)
    seed = Producer({"bootstrap.servers": bootstrap})
    for number in (1, 2, 3):
        seed.produce(source, value=str(number).encode())
    assert seed.flush(10) == 0

    with pytest.raises(RuntimeError, match="crash before commit"):
        copy_times_ten(bootstrap, source, target, group, fail_before_commit=True)
    assert copy_times_ten(bootstrap, source, target, group) == 3
    assert _read(bootstrap, target, "read_committed") == [10, 20, 30]
    assert _read(bootstrap, target, "read_uncommitted") == [10, 20, 30, 10, 20, 30]
