"""Scaled dot-product attention with an optional causal mask."""

from typing import NamedTuple

import numpy as np
from numpy.typing import NDArray

Floats = NDArray[np.float64]


class Attention(NamedTuple):
    weights: Floats
    output: Floats


def scaled_dot_product_attention(
    queries: Floats, keys: Floats, values: Floats, *, causal: bool = False
) -> Attention:
    if len(keys) != len(values) or queries.shape[1] != keys.shape[1]:
        raise ValueError("each key needs one value, and queries and keys need the same size")
    if causal and len(queries) != len(keys):
        raise ValueError("with causal, query i and key i must be the same token")
    scores = queries @ keys.T / np.sqrt(keys.shape[1])
    if causal:
        scores = np.where(np.tri(len(queries), len(keys), dtype=np.bool_), scores, -np.inf)
    exponentials = np.exp(scores - scores.max(axis=1, keepdims=True))
    weights = exponentials / exponentials.sum(axis=1, keepdims=True)
    return Attention(weights, weights @ values)
