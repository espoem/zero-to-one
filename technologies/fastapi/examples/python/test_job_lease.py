"""Tests for the lease of a job."""

from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from lib.job_lease import Lease, claim, finish, postpone

START = datetime(2026, 1, 1, tzinfo=UTC)
SECOND = timedelta(seconds=1)

steps = st.tuples(
    st.integers(0, 4), st.sampled_from(["claim", "finish", "postpone"]), st.integers(0, 5)
)


@given(st.lists(steps, max_size=30))
def test_only_the_newest_worker_finishes_a_job_and_no_lease_is_broken(
    history: list[tuple[int, str, int]],
) -> None:
    job = Lease(START)
    now = START
    for pause, kind, worker in history:
        now += pause * SECOND
        before = job
        if kind == "claim":
            after = claim(job, now, 3 * SECOND, 4)
            assert after is None or now >= before.free_at
        else:
            after = finish(job, worker) if kind == "finish" else postpone(job, worker, now + SECOND)
            assert (after is not None) == (job.state == "open" and worker == job.attempt)
        job = after or job
        assert job.attempt <= 4
        if before.state != "open":
            assert job == before


def test_a_job_whose_workers_all_disappear_fails_after_the_last_attempt() -> None:
    job = Lease(START)
    for second in (0, 10, 20):
        job = claim(job, START + second * SECOND, 10 * SECOND, 3) or job
    assert job == Lease(START + 30 * SECOND, attempt=3)
    assert claim(job, START + 29 * SECOND, 10 * SECOND, 3) is None
    last = claim(job, START + 30 * SECOND, 10 * SECOND, 3)
    assert last is not None
    assert last.state == "failed"
