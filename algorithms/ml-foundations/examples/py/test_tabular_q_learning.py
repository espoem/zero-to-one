from __future__ import annotations

from random import Random

import pytest
from tabular_q_learning import Transition, greedy_action, q_learning, td_target

# Five cells. The left exit pays 1 after one step, the right exit pays 10 after four.
CORRIDOR = [
    [
        Transition(cell - 1, 1 if cell == 1 else 0, cell <= 1),
        Transition(cell + 1, 10 if cell == 4 else 0, cell == 4),
    ]
    for cell in range(5)
]


def learn(epsilon: float, alpha: float = 0.5) -> list[list[float]]:
    return q_learning(
        CORRIDOR,
        start=1,
        gamma=0.9,
        episodes=3000,
        max_steps=100,
        alpha=alpha,
        epsilon=epsilon,
        random=Random(7),
    )


def test_random_behaviour_still_learns_the_values_of_the_best_policy() -> None:
    q = learn(epsilon=1)
    assert [greedy_action(q, cell) for cell in range(1, 5)] == [1, 1, 1, 1]
    assert [q[cell][1] for cell in range(1, 5)] == pytest.approx([7.29, 8.1, 9, 10])


def test_without_exploration_the_larger_reward_is_never_found() -> None:
    q = learn(epsilon=0)
    assert greedy_action(q, 1) == 0
    assert q[1][1] == 0


def test_only_the_end_of_the_task_removes_the_future_from_the_target() -> None:
    q = [[0.0, 0.0], [4.0, 6.0]]
    assert td_target(q, Transition(1, 1, True), 0.5) == 1
    assert td_target(q, Transition(1, 1, False), 0.5) == 4


def test_a_step_size_of_zero_is_refused() -> None:
    with pytest.raises(ValueError):
        learn(epsilon=1, alpha=0)
