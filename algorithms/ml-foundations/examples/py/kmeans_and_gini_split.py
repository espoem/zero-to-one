"""k-means (Lloyd) and the best Gini split of one decision-tree node."""

from typing import NamedTuple

import numpy as np
from numpy.typing import NDArray

Floats = NDArray[np.float64]
Ints = NDArray[np.int64]


class Clustering(NamedTuple):
    centers: Floats
    labels: Ints
    inertia: float


class Split(NamedTuple):
    feature: int
    threshold: float
    impurity: float


def k_means(points: Floats, start: Floats) -> Clustering:
    if len(start) == 0 or len(points) < len(start):
        raise ValueError("need at least one center and one point for each center")
    centers = start.astype(np.float64)
    labels: Ints = np.full(len(points), -1, dtype=np.int64)
    while True:
        distances = ((points[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        assigned = distances.argmin(axis=1)
        if np.array_equal(assigned, labels):
            return Clustering(centers, labels, float(distances.min(axis=1).sum()))
        labels = assigned
        for c in range(len(centers)):
            members = points[labels == c]
            if len(members) > 0:
                centers[c] = members.mean(axis=0)


def _gini(counts: Floats) -> Floats:
    """Impurity of each row of class counts. Every row holds at least one sample."""
    shares = counts / counts.sum(axis=1, keepdims=True)
    return np.asarray(1.0 - (shares**2).sum(axis=1), dtype=np.float64)


def best_gini_split(rows: Floats, labels: Ints) -> Split | None:
    one_hot = np.eye(int(labels.max()) + 1)[labels]
    sizes = np.arange(1, len(rows), dtype=np.float64)
    best: Split | None = None
    for feature in range(rows.shape[1]):
        order = rows[:, feature].argsort(kind="stable")
        values = rows[order, feature]
        left = one_hot[order].cumsum(axis=0)
        right = left[-1] - left[:-1]
        weighted = (sizes * _gini(left[:-1]) + sizes[::-1] * _gini(right)) / len(rows)
        weighted[values[:-1] == values[1:]] = np.inf
        if weighted.size == 0 or np.isinf(weighted.min()):
            continue
        cut = int(weighted.argmin())
        if best is None or weighted[cut] < best.impurity:
            middle = values[cut] + (values[cut + 1] - values[cut]) / 2
            best = Split(feature, float(middle), float(weighted[cut]))
    return best
