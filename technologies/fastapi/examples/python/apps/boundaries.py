"""Blocking work, waiting work and heavy work, each at its right place."""

import asyncio
import hashlib
from collections.abc import AsyncIterator
from concurrent.futures import Executor, ProcessPoolExecutor
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool


def fingerprint(text: str) -> str:
    """Heavy work for the processor: about 0.1 seconds."""
    return hashlib.pbkdf2_hmac("sha256", text.encode(), b"document", 300_000).hex()


async def open_workers() -> AsyncIterator[Executor]:
    with ProcessPoolExecutor(max_workers=2) as workers:
        yield workers


type Workers = Annotated[Executor, Depends(open_workers, scope="lifespan")]

app = FastAPI()


@app.get("/size")
def size(name: str) -> int:
    """`def`: FastAPI runs it in a thread, so blocking calls are fine."""
    return Path(__file__).with_name(name).stat().st_size


@app.get("/mixed")
async def mixed(name: str) -> int:
    """`async def` with one blocking call: this call moves to a thread."""
    return len(await run_in_threadpool(Path(__file__).with_name(name).read_bytes))


@app.get("/fingerprint")
async def heavy(text: str, workers: Workers) -> str:
    """Heavy work goes to another process."""
    return await asyncio.get_running_loop().run_in_executor(workers, fingerprint, text)


async def rating() -> int:
    await asyncio.sleep(0.05)
    return 5


async def comments() -> list[str]:
    await asyncio.sleep(0.05)
    return ["Good"]


@app.get("/summary")
async def summary() -> tuple[int, list[str]]:
    """Two calls at the same time, with one time limit for both."""
    try:
        async with asyncio.timeout(1), asyncio.TaskGroup() as group:
            stars = group.create_task(rating())
            texts = group.create_task(comments())
    except TimeoutError:
        raise HTTPException(504, "A service did not answer in time") from None
    return stars.result(), texts.result()
