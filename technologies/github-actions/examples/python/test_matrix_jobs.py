"""Tests for the jobs of a GitHub Actions matrix."""

from math import prod

from hypothesis import given
from hypothesis import strategies as st

from lib.matrix_jobs import Job, Value, matrix_jobs

AXES: dict[str, list[Value]] = {"os": ["linux", "windows"], "node": [24, 26]}


@given(st.lists(st.integers(1, 4), min_size=1, max_size=4))
def test_the_number_of_jobs_is_the_product_of_the_axes(sizes: list[int]) -> None:
    assert len(matrix_jobs({f"a{i}": range(size) for i, size in enumerate(sizes)})) == prod(sizes)


def test_an_exclude_needs_only_a_part_of_the_axes() -> None:
    assert {job["os"] for job in matrix_jobs(AXES, [{"os": "windows"}])} == {"linux"}


def test_an_include_extends_a_job_or_adds_one() -> None:
    fitting: Job = {"os": "windows", "node": 26, "npm": 12}
    new: Job = {"os": "mac"}
    jobs = matrix_jobs(AXES, include=[fitting, new])
    assert len(jobs) == 5
    assert jobs[3] == fitting
    assert jobs[4] == new


def test_an_include_does_not_extend_an_added_job() -> None:
    include: list[Job] = [{"os": "mac"}, {"os": "mac", "node": 26}]
    assert matrix_jobs(AXES, include=include)[4:] == include


def test_only_an_include_gives_one_job_for_each_entry() -> None:
    assert matrix_jobs(include=[{"site": "eu"}, {"site": "us"}]) == [{"site": "eu"}, {"site": "us"}]


def test_the_example_of_the_documentation() -> None:
    jobs = matrix_jobs(
        {"fruit": ["apple", "pear"], "animal": ["cat", "dog"]},
        include=[
            {"color": "green"},
            {"color": "pink", "animal": "cat"},
            {"fruit": "apple", "shape": "circle"},
            {"fruit": "banana"},
            {"fruit": "banana", "animal": "cat"},
        ],
    )
    assert jobs == [
        {"fruit": "apple", "animal": "cat", "color": "pink", "shape": "circle"},
        {"fruit": "apple", "animal": "dog", "color": "green", "shape": "circle"},
        {"fruit": "pear", "animal": "cat", "color": "pink"},
        {"fruit": "pear", "animal": "dog", "color": "green"},
        {"fruit": "banana"},
        {"fruit": "banana", "animal": "cat"},
    ]
