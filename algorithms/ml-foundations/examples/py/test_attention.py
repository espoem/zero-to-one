"""Checks the worked example, the causal mask, and why the scores are divided by sqrt(d_k)."""

import numpy as np
import pytest
from attention import scaled_dot_product_attention

QUERIES = np.array([[2, 0, 0, 0], [2, 0, 2, 0], [0, 2, 2, 0]], dtype=np.float64)
KEYS = np.array([[1, 1, 0, 0], [0, 1, 1, 1], [1, 0, 0, 1]], dtype=np.float64)
VALUES = np.array([[1, 0], [0, 1], [1, 1]], dtype=np.float64)


def test_worked_example() -> None:
    result = scaled_dot_product_attention(QUERIES, KEYS, VALUES, causal=True)
    assert result.weights == pytest.approx(
        np.array([[1, 0, 0], [0.5, 0.5, 0], [0.245, 0.665, 0.090]]), abs=5e-4
    )
    assert result.output == pytest.approx(np.array([[1, 0], [0.5, 0.5], [0.335, 0.755]]), abs=5e-4)


@pytest.mark.parametrize("seed", range(5))
def test_a_later_token_does_not_change_earlier_outputs(seed: int) -> None:
    q, k, v = np.random.default_rng(seed).normal(size=(3, 8, 16))
    full = scaled_dot_product_attention(q, k, v, causal=True).output
    for n in range(1, 9):
        prefix = scaled_dot_product_attention(q[:n], k[:n], v[:n], causal=True).output
        assert prefix == pytest.approx(full[:n], abs=1e-12)


def test_without_scaling_the_largest_weight_goes_to_one() -> None:
    size = 512
    q, k, v = np.random.default_rng(0).normal(size=(3, 64, size))
    scaled = scaled_dot_product_attention(q, k, v).weights
    unscaled = scaled_dot_product_attention(q * np.sqrt(size), k, v).weights
    assert (q @ k.T).var() == pytest.approx(size, rel=0.1)
    assert np.median(scaled.max(axis=1)) < 0.2
    assert np.median(unscaled.max(axis=1)) > 0.9


def test_rejects_matrices_that_do_not_fit_together() -> None:
    with pytest.raises(ValueError, match="same size"):
        scaled_dot_product_attention(QUERIES, KEYS[:, :2], VALUES)
    with pytest.raises(ValueError, match="same token"):
        scaled_dot_product_attention(QUERIES[-1:], KEYS, VALUES, causal=True)
