"""Tests for the normal forms from functional dependencies."""

from itertools import chain, combinations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.normal_forms import (
    Attributes,
    Dependency,
    attribute_closure,
    candidate_keys,
    decompose_bcnf,
    highest_normal_form,
    synthesize_3nf,
)

Row = dict[str, int]


def fd(left: str, right: str) -> Dependency:
    return Dependency(tuple(left), tuple(right))


def sets(*parts: str) -> list[Attributes]:
    return [tuple(part) for part in parts]


def power_set(items: Attributes) -> list[Attributes]:
    return list(chain.from_iterable(combinations(items, n) for n in range(len(items) + 1)))


class Oracle:
    """X+ is the intersection of all sets that contain X and are closed under F."""

    def __init__(self, attributes: Attributes, dependencies: list[Dependency]) -> None:
        self.attributes = attributes
        self.closed = [
            set(subset)
            for subset in power_set(attributes)
            if all(
                not set(d.left) <= set(subset) or set(d.right) <= set(subset) for d in dependencies
            )
        ]

    def closure(self, start: Attributes) -> Attributes:
        above = [subset for subset in self.closed if set(start) <= subset]
        return tuple(name for name in self.attributes if all(name in subset for subset in above))

    def keys(self, part: Attributes) -> list[Attributes]:
        """Candidate keys of a part under the dependencies projected from F+."""
        superkeys = [x for x in power_set(part) if set(part) <= set(self.closure(x))]
        return [x for x in superkeys if not any(set(y) < set(x) for y in superkeys)]

    def violations(self, part: Attributes) -> list[str]:
        """The determined attributes of each BCNF violation in the part."""
        return [
            name
            for left in power_set(part)
            if not set(part) <= set(self.closure(left))
            for name in self.closure(left)
            if name in part and name not in left
        ]

    def is_bcnf(self, part: Attributes) -> bool:
        return not self.violations(part)

    def is_3nf(self, part: Attributes) -> bool:
        prime = set(chain(*self.keys(part)))
        return prime.issuperset(self.violations(part))

    def is_2nf(self, part: Attributes) -> bool:
        keys = self.keys(part)
        prime = set(chain(*keys))
        return all(
            name in prime or name not in part
            for key in keys
            for subset in power_set(key)
            if len(subset) < len(key)
            for name in self.closure(subset)
        )


def preserves(
    attributes: Attributes, dependencies: list[Dependency], parts: list[Attributes]
) -> bool:
    """Do the dependencies projected on the parts still imply every dependency of F?"""
    truth = Oracle(attributes, dependencies)
    projected = [
        Dependency(left, tuple(name for name in truth.closure(left) if name in part))
        for part in parts
        for left in power_set(part)
    ]
    kept = Oracle(attributes, projected)
    return all(set(d.right) <= set(kept.closure(d.left)) for d in dependencies)


def repair(rows: list[Row], dependencies: list[Dependency]) -> list[Row]:
    """Make rows satisfy F: two values that must be equal become one in the whole column."""
    table = [dict(row) for row in rows]
    changed = True
    while changed:
        changed = False
        for d in dependencies:
            for first in table:
                for second in table:
                    if any(first[name] != second[name] for name in d.left):
                        continue
                    for name in d.right:
                        old, new = second[name], first[name]
                        if old == new:
                            continue
                        for row in table:
                            if row[name] == old:
                                row[name] = new
                        changed = True
    return table


def distinct(rows: list[Row]) -> set[tuple[tuple[str, int], ...]]:
    return {tuple(sorted(row.items())) for row in rows}


def join_of_projections(
    rows: list[Row], parts: list[Attributes]
) -> set[tuple[tuple[str, int], ...]]:
    """The natural join of the projections of the rows on the parts."""
    joined: list[Row] = [{}]
    for part in parts:
        projection = [
            dict(row) for row in distinct([{name: row[name] for name in part} for row in rows])
        ]
        joined = [
            left | right
            for left in joined
            for right in projection
            if all(left.get(name, right[name]) == right[name] for name in part)
        ]
    return distinct(joined)


@st.composite
def schemas(draw: st.DrawFn) -> tuple[Attributes, list[Dependency], list[Row]]:
    attributes = tuple("abcde"[: draw(st.integers(1, 5))])
    side = st.lists(st.sampled_from(attributes), min_size=1, unique=True).map(tuple)
    dependencies = draw(st.lists(st.builds(Dependency, side, side), max_size=5))
    row = st.fixed_dictionaries({name: st.integers(0, 2) for name in attributes})
    return attributes, dependencies, draw(st.lists(row, max_size=6))


LESSON = ("room", "slot", "course", "teacher", "phone")
LESSON_RULES = [
    Dependency(("room", "slot"), ("course",)),
    Dependency(("course",), ("teacher", "phone")),
    Dependency(("teacher",), ("phone",)),
]


def test_lesson_table_of_the_module_splits_into_three_tables() -> None:
    assert attribute_closure(LESSON, LESSON_RULES, ["course"]) == ("course", "teacher", "phone")
    assert candidate_keys(LESSON, LESSON_RULES) == [("room", "slot")]
    assert highest_normal_form(LESSON, LESSON_RULES) == "2NF"
    assert decompose_bcnf(LESSON, LESSON_RULES) == [
        ("teacher", "phone"),
        ("course", "teacher"),
        ("room", "slot", "course"),
    ]
    assert synthesize_3nf(LESSON, LESSON_RULES) == [
        ("course", "teacher"),
        ("teacher", "phone"),
        ("room", "slot", "course"),
    ]


def test_bcnf_loses_a_dependency_of_the_student_course_teacher_table() -> None:
    table = ("student", "course", "teacher")
    rules = [
        Dependency(("student", "course"), ("teacher",)),
        Dependency(("teacher",), ("course",)),
    ]
    assert highest_normal_form(table, rules) == "3NF"
    assert candidate_keys(table, rules) == [("student", "course"), ("student", "teacher")]
    parts = decompose_bcnf(table, rules)
    assert parts == [("course", "teacher"), ("student", "teacher")]
    assert not preserves(table, rules, parts)
    assert synthesize_3nf(table, rules) == [table]


def test_projected_dependency_that_f_does_not_list_breaks_bcnf() -> None:
    rules = [fd("a", "b"), fd("bc", "d")]
    assert highest_normal_form(tuple("acde"), []) == "BCNF"
    assert attribute_closure(tuple("abcde"), rules, tuple("ac")) == tuple("abcd")
    assert highest_normal_form(tuple("acde"), [fd("ac", "d")]) == "1NF"
    assert decompose_bcnf(tuple("abcde"), rules) == sets("ab", "acd", "ace")
    assert synthesize_3nf(tuple("abcde"), rules) == sets("ab", "bcd", "ace")


def test_split_on_columns_that_are_no_key_adds_rows_that_were_never_there() -> None:
    rows = [{"a": 0, "b": 0, "c": 0}, {"a": 1, "b": 0, "c": 1}]
    assert len(join_of_projections(rows, sets("ab", "bc"))) == 4


def test_equal_tables_are_kept_once_and_no_dependencies_give_one_table() -> None:
    assert synthesize_3nf(tuple("ab"), [fd("a", "b"), fd("b", "a")]) == sets("ab")
    assert synthesize_3nf(tuple("ab"), []) == sets("ab")
    assert decompose_bcnf(tuple("a"), []) == sets("a")


def test_bad_input_is_refused() -> None:
    with pytest.raises(ValueError, match="no attributes"):
        candidate_keys((), [])
    with pytest.raises(ValueError, match="unique"):
        candidate_keys(("a", "a"), [])
    with pytest.raises(ValueError, match="unknown attribute: z"):
        decompose_bcnf(("a",), [fd("a", "z")])
    with pytest.raises(ValueError, match="both sides"):
        synthesize_3nf(("a",), [fd("", "a")])
    with pytest.raises(ValueError, match="both sides"):
        highest_normal_form(("a",), [fd("a", "")])
    with pytest.raises(ValueError, match="unknown attribute: z"):
        attribute_closure(("a",), [], ("z",))


@settings(max_examples=300, deadline=None)
@given(schemas())
def test_closure_keys_and_normal_form_agree_with_brute_force(
    schema: tuple[Attributes, list[Dependency], list[Row]],
) -> None:
    attributes, dependencies, _ = schema
    truth = Oracle(attributes, dependencies)
    for start in power_set(attributes):
        assert attribute_closure(attributes, dependencies, start) == truth.closure(start)
    assert sorted(candidate_keys(attributes, dependencies)) == sorted(truth.keys(attributes))
    expected = (
        "BCNF"
        if truth.is_bcnf(attributes)
        else "3NF"
        if truth.is_3nf(attributes)
        else "2NF"
        if truth.is_2nf(attributes)
        else "1NF"
    )
    assert highest_normal_form(attributes, dependencies) == expected


@settings(max_examples=300, deadline=None)
@given(schemas())
def test_every_bcnf_part_is_in_bcnf_and_the_join_gives_back_the_rows(
    schema: tuple[Attributes, list[Dependency], list[Row]],
) -> None:
    attributes, dependencies, rows = schema
    parts = decompose_bcnf(attributes, dependencies)
    truth = Oracle(attributes, dependencies)
    assert all(truth.is_bcnf(part) for part in parts)
    assert set(chain(*parts)) == set(attributes)
    table = repair(rows, dependencies)
    assert join_of_projections(table, parts) == distinct(table)


@settings(max_examples=300, deadline=None)
@given(schemas())
def test_3nf_synthesis_keeps_dependencies_is_lossless_and_gives_3nf_parts(
    schema: tuple[Attributes, list[Dependency], list[Row]],
) -> None:
    attributes, dependencies, rows = schema
    parts = synthesize_3nf(attributes, dependencies)
    truth = Oracle(attributes, dependencies)
    assert all(truth.is_3nf(part) for part in parts)
    assert preserves(attributes, dependencies, parts)
    table = repair(rows, dependencies)
    assert join_of_projections(table, parts) == distinct(table)
    assert synthesize_3nf(attributes, dependencies[::-1]) == parts
