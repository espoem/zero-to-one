"""Proofs for Module 12: what tests can show, logs, traces and health checks."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Any

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient
from hypothesis import given
from hypothesis import strategies as st
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from apps.observed import JsonFormatter, create_app, database_check
from support import running


def test_random_input_finds_the_forgotten_case() -> None:
    client = TestClient(create_app(), raise_server_exceptions=False)

    @given(st.integers())
    def never_an_error_500(people: int) -> None:
        assert client.get(f"/share/{people}").status_code < 500

    with pytest.raises(AssertionError) as caught:
        never_an_error_500()
    assert "people=0" in "".join(caught.value.__notes__)


def test_the_asgi_transport_collects_a_stream_and_a_server_does_not() -> None:
    log: list[str] = []
    example = FastAPI()

    async def parts() -> AsyncIterator[str]:
        for number in range(3):
            log.append(f"made {number}")
            yield f"{number}\n"
            await asyncio.sleep(0.05)

    @example.get("/")
    async def read() -> StreamingResponse:
        return StreamingResponse(parts())

    async def read_with(url: str, transport: httpx2.ASGITransport | None = None) -> list[str]:
        log.clear()
        async with (
            httpx2.AsyncClient(base_url=url, transport=transport) as client,
            client.stream("GET", "/") as answer,
        ):
            async for line in answer.aiter_lines():
                log.append(f"read {line}")
        return log

    together = ["made 0", "made 1", "made 2", "read 0", "read 1", "read 2"]
    assert asyncio.run(read_with("http://test", httpx2.ASGITransport(example))) == together
    with running(example) as url:
        assert asyncio.run(read_with(url))[:3] == ["made 0", "read 0", "made 1"]


@pytest.fixture
def lines(caplog: pytest.LogCaptureFixture) -> Callable[[], list[dict[str, Any]]]:
    texts: list[str] = []

    class Keep(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            texts.append(self.format(record))

    handler = Keep()
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("shelf")
    caplog.set_level(logging.INFO, logger="shelf")
    logger.addHandler(handler)
    return lambda: [json.loads(text) for text in texts]


def test_each_log_line_belongs_to_its_request(
    lines: Callable[[], list[dict[str, Any]]],
) -> None:
    async def main() -> None:
        transport = httpx2.ASGITransport(create_app({"tracer_provider": TracerProvider()}))
        async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
            await asyncio.gather(*(client.get(f"/share/{n}") for n in range(1, 21)))

    asyncio.run(main())
    found = lines()
    assert sorted(line["people"] for line in found) == list(range(1, 21))
    assert len({line["request_id"] for line in found}) == 20
    assert len({line["trace_id"] for line in found}) == 20


def test_a_trace_continues_and_its_name_is_the_path_with_the_placeholder() -> None:
    memory = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(memory))
    client = TestClient(create_app({"tracer_provider": provider}))
    trace_id = "a" * 32
    client.get("/share/4", headers={"traceparent": f"00-{trace_id}-{'b' * 16}-01"})
    client.get("/health/live")
    spans = memory.get_finished_spans()
    assert {f"{span.context.trace_id:x}" for span in spans if span.context} == {trace_id}
    assert [span.name for span in spans] == [
        "fastapi.dependencies",
        "fastapi.endpoint",
        "fastapi.serialization",
        "GET /share/{people}",
    ]


def test_the_time_of_requests_is_measured_in_buckets() -> None:
    reader = InMemoryMetricReader()
    provider = MeterProvider(metric_readers=[reader])
    client = TestClient(create_app({"meter_provider": provider}), raise_server_exceptions=False)
    for people in (1, 2, 0):
        client.get(f"/share/{people}")
    data = json.loads(reader.get_metrics_data().to_json())  # type: ignore[union-attr]
    metrics = data["resource_metrics"][0]["scope_metrics"][0]["metrics"]
    [duration] = [m for m in metrics if m["name"] == "http.server.request.duration"]
    points = {
        point["attributes"]["http.response.status_code"]: point
        for point in duration["data"]["data_points"]
    }
    assert {status: point["count"] for status, point in points.items()} == {200: 2, 500: 1}
    assert points[200]["attributes"]["http.route"] == "/share/{people}"
    assert points[200]["explicit_bounds"][:3] == [0.005, 0.01, 0.025]


async def away() -> None:
    raise ConnectionError("the database is away")


async def hangs() -> None:
    await asyncio.sleep(60)


@pytest.mark.parametrize("check", [away, hangs])
def test_a_missing_database_makes_the_process_not_ready_but_alive(
    check: Callable[[], Awaitable[None]],
) -> None:
    app = create_app()
    client = TestClient(app)
    assert client.get("/health/ready").status_code == 200
    app.dependency_overrides[database_check] = lambda: check
    assert client.get("/health/ready").status_code == 503
    assert client.get("/health/live").status_code == 200
