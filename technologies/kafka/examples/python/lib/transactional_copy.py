from confluent_kafka import Consumer, KafkaException, Producer


def copy_times_ten(
    bootstrap: str,
    source: str,
    target: str,
    group: str,
    *,
    fail_before_commit: bool = False,
    idle_timeout: float = 5.0,
) -> int:
    """Copies numbers times ten until `source` is idle. Returns the number of input records."""
    consumer = Consumer(
        {
            "bootstrap.servers": bootstrap,
            "group.id": group,
            "enable.auto.commit": False,
            "auto.offset.reset": "earliest",
            "isolation.level": "read_committed",
        }
    )
    producer = Producer({"bootstrap.servers": bootstrap, "transactional.id": f"{group}-0"})
    copied = 0
    in_transaction = False
    try:
        consumer.subscribe([source])
        producer.init_transactions(30)
        while messages := consumer.consume(num_messages=500, timeout=idle_timeout):
            producer.begin_transaction()
            in_transaction = True
            for message in messages:
                error = message.error()
                if error is not None:
                    raise KafkaException(error)
                value = message.value()
                assert value is not None
                producer.produce(target, value=str(int(value) * 10).encode())
            producer.send_offsets_to_transaction(
                consumer.position(consumer.assignment()), consumer.consumer_group_metadata(), 30
            )
            producer.flush(30)
            if fail_before_commit:
                raise RuntimeError("crash before commit")
            producer.commit_transaction(30)
            in_transaction = False
            copied += len(messages)
    except Exception:
        if in_transaction:
            producer.abort_transaction(30)
        raise
    finally:
        consumer.close()
    return copied
