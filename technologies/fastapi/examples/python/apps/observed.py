"""Logs as JSON with a request id, and two kinds of health checks."""

import asyncio
import json
import logging
import logging.config
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from typing import Annotated, Any
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException
from fastapi.telemetry import TelemetryConfig
from opentelemetry import trace
from starlette.types import ASGIApp, Receive, Scope, Send

request_id: ContextVar[str | None] = ContextVar("request_id", default=None)
log = logging.getLogger("shelf")


class JsonFormatter(logging.Formatter):
    """One line of JSON for each record. The code that logs does not pass the id."""

    def format(self, record: logging.LogRecord) -> str:
        span = trace.get_current_span().get_span_context()
        line: dict[str, Any] = {
            "time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "text": record.getMessage(),
            "request_id": request_id.get(),
            "trace_id": trace.format_trace_id(span.trace_id) if span.is_valid else None,
            **getattr(record, "fields", {}),
        }
        if record.exc_info:
            line["error"] = self.formatException(record.exc_info)
        return json.dumps(line, default=str)


LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": JsonFormatter}},
    "handlers": {"out": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"level": "INFO", "handlers": ["out"]},
}


class RequestId:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        token = request_id.set(uuid4().hex)
        try:
            await self.app(scope, receive, send)
        finally:
            request_id.reset(token)


def database_check() -> Callable[[], Awaitable[None]]:
    """The real service returns a function that sends `SELECT 1`."""
    return lambda: asyncio.sleep(0)


async def ready(check: Annotated[Callable[[], Awaitable[None]], Depends(database_check)]) -> None:
    try:
        async with asyncio.timeout(1):
            await check()
    except Exception as error:
        log.warning("Not ready", exc_info=error)
        raise HTTPException(503, "Not ready") from error


def quiet(scope: Scope) -> bool:
    """Health checks come every few seconds. They would hide the real requests."""
    return str(scope["path"]).startswith("/health/")


def create_app(telemetry: TelemetryConfig | None = None) -> FastAPI:
    app = FastAPI(telemetry={"exclude": quiet, **(telemetry or {})})
    app.add_middleware(RequestId)

    @app.get("/health/live")
    async def live() -> str:
        return "ok"

    @app.get("/health/ready", dependencies=[Depends(ready)])
    async def is_ready() -> str:
        return "ok"

    @app.get("/share/{people}")
    def share(people: int) -> float:
        log.info("Sharing", extra={"fields": {"people": people}})
        return 100 / people

    return app
