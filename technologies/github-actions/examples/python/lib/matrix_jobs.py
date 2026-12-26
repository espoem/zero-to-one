"""Jobs of a GitHub Actions matrix (MATRIX_JOBS)."""

from collections.abc import Mapping, Sequence
from itertools import product

type Value = str | int | bool
type Job = Mapping[str, Value]


def matrix_jobs(
    axes: Mapping[str, Sequence[Value]] | None = None,
    exclude: Sequence[Job] = (),
    include: Sequence[Job] = (),
) -> list[dict[str, Value]]:
    """All combinations of the axes, then the exclude rules, then the include entries."""
    axes = axes or {}
    combinations = product(*axes.values()) if axes else ()
    original = [dict(zip(axes, values, strict=True)) for values in combinations]
    original = [job for job in original if not any(r.items() <= job.items() for r in exclude)]

    jobs = [dict(job) for job in original]
    added = []
    for extra in include:
        fixed = {key: value for key, value in extra.items() if key in axes}.items()
        fits = [index for index, job in enumerate(original) if fixed <= job.items()]
        for index in fits:
            jobs[index].update(extra)
        if not fits:
            added.append(dict(extra))
    return jobs + added
