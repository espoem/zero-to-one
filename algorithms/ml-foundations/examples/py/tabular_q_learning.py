from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from random import Random


@dataclass(frozen=True, slots=True)
class Transition:
    next: int
    reward: float
    terminal: bool
    """True only when the task itself ends, never when a step limit cuts the episode."""


type Transitions = Sequence[Sequence[Transition]]
type QTable = list[list[float]]


def td_target(q: QTable, transition: Transition, gamma: float) -> float:
    if transition.terminal:
        return transition.reward
    return transition.reward + gamma * max(q[transition.next])


def greedy_action(q: QTable, state: int) -> int:
    return q[state].index(max(q[state]))


def q_learning(
    transitions: Transitions,
    *,
    start: int,
    gamma: float,
    episodes: int,
    max_steps: int,
    alpha: float,
    epsilon: float,
    random: Random,
) -> QTable:
    if not (0 < alpha <= 1 and 0 <= epsilon <= 1 and 0 <= gamma < 1):
        raise ValueError("needs 0 < alpha <= 1, 0 <= epsilon <= 1 and 0 <= gamma < 1")
    q: QTable = [[0.0] * len(actions) for actions in transitions]
    for _ in range(episodes):
        state = start
        for _ in range(max_steps):
            if random.random() < epsilon:
                action = random.randrange(len(transitions[state]))
            else:
                action = greedy_action(q, state)
            transition = transitions[state][action]
            q[state][action] += alpha * (td_target(q, transition, gamma) - q[state][action])
            if transition.terminal:
                break
            state = transition.next
    return q
