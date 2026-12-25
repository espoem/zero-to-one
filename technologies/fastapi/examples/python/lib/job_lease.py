"""Who may work on a job: a lease with a time limit and a number for each attempt."""

from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Literal


@dataclass(frozen=True)
class Lease:
    """The state of a job. Nobody may take an open job before `free_at`."""

    free_at: datetime
    attempt: int = 0  # how often a worker has taken it; also the pass for the newest worker
    state: Literal["open", "done", "failed"] = "open"


def claim(job: Lease, now: datetime, lease: timedelta, attempts: int) -> Lease | None:
    """A worker takes the job until `now + lease`. After the last attempt, the job has failed."""
    if job.state != "open" or now < job.free_at:
        return None
    if job.attempt >= attempts:
        return replace(job, state="failed")
    return replace(job, attempt=job.attempt + 1, free_at=now + lease)


def finish(job: Lease, attempt: int) -> Lease | None:
    """The worker of this attempt is ready. `None` means that somebody else has the job now."""
    if job.state != "open" or job.attempt != attempt:
        return None
    return replace(job, state="done")


def postpone(job: Lease, attempt: int, until: datetime) -> Lease | None:
    """The worker needs more time, or it gives the job back and wants a pause before a new try."""
    if job.state != "open" or job.attempt != attempt:
        return None
    return replace(job, free_at=until)
