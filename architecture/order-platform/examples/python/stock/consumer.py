"""The background program: reads orders from Kafka, changes the shelf and answers.

python -m stock.consumer
"""

import signal
import sys
import time
from types import FrameType
from typing import Literal

from confluent_kafka import Consumer, KafkaError, Message, Producer
from pymongo import MongoClient
from pymongo.errors import PyMongoError

from stock.contract import Placed, StockMessage, WrongRecord, read_order_message
from stock.log import log
from stock.settings import settings
from stock.store import Client, finish, reserve

type Headers = list[tuple[str, str | bytes | None]]


class NotSent(Exception):
    pass


class Sender:
    """Sends one record and waits until Kafka has it."""

    def __init__(self) -> None:
        self._producer = Producer(
            {
                "bootstrap.servers": settings.kafka,
                "enable.idempotence": True,
                "message.timeout.ms": 10_000,
            }
        )

    def send(self, topic: str, key: bytes | None, value: bytes | None, headers: Headers) -> None:
        problems: list[KafkaError | None] = []
        self._producer.produce(
            topic, value, key, headers=headers, on_delivery=lambda error, _: problems.append(error)
        )
        self._producer.flush()
        if problems != [None]:
            raise NotSent(str(problems))


def answer(client: Client, text: bytes, trace: str) -> StockMessage | None:
    """Handles one record. A repeated record gives the same answer again."""
    message = read_order_message(text)
    if message is None:
        return None
    order = str(message.orderId)
    if isinstance(message, Placed):
        result = reserve(client, message)
        log(result.type, trace, order=order)
        return result
    end: Literal["sold", "returned"] = "sold" if message.type == "order.confirmed" else "returned"
    finish(client, message.orderId, end)
    log(end, trace, order=order)
    return None


def handle(client: Client, sender: Sender, record: Message) -> None:
    headers: Headers = list(dict(record.headers() or []).items())
    trace = dict(headers).get("traceparent") or b""
    trace_text = trace.decode(errors="replace") if isinstance(trace, bytes) else trace
    try:
        result = answer(client, record.value() or b"", trace_text)
    except WrongRecord as error:
        dead: Headers = [*headers, ("reason", str(error))]
        sender.send(f"{record.topic()}.dead", record.key(), record.value(), dead)
        return
    if result is not None:
        value = result.model_dump_json().encode()
        sender.send("stock", str(result.orderId).encode(), value, headers)


def main() -> None:
    stopping = False

    def stop(_number: int, _frame: FrameType | None) -> None:
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    client: Client = MongoClient(settings.mongodb_url, timeoutMS=settings.mongodb_seconds * 1_000)
    sender = Sender()
    consumer = Consumer(
        {
            "bootstrap.servers": settings.kafka,
            "group.id": "stock",
            "enable.auto.commit": False,
            "auto.offset.reset": "earliest",
            # KIP-848: the broker shares out the partitions. A program that dies while it joins
            # does not hold up the others, as it does with the old protocol.
            "group.protocol": "consumer",
        }
    )
    consumer.subscribe(["orders"])
    print("ready", flush=True)
    while not stopping:
        record = consumer.poll(0.5)
        if record is None:
            continue
        if (problem := record.error()) is not None:
            print(problem, file=sys.stderr, flush=True)
            continue
        while not stopping:
            try:
                handle(client, sender, record)
            except (PyMongoError, NotSent) as error:
                # The record is fine and must wait, and with it all next ones of this program.
                print(f"again: {error}", file=sys.stderr, flush=True)
                time.sleep(0.5)
                continue
            # Only now: the shelf has changed, and Kafka has the answer.
            consumer.commit(message=record, asynchronous=False)
            break
    consumer.close()
    client.close()


if __name__ == "__main__":
    main()
