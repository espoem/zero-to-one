import math
from collections.abc import Callable


def refresh_early(
    now: float,
    expires_at: float,
    load_time: float,
    random: Callable[[], float],
    beta: float = 1,
) -> bool:
    """Decides at each read whether this reader loads the value again before it expires.

    All times are in the same unit, and `load_time` is how long the last load took.
    A `beta` of more than 1 refreshes earlier, less than 1 later.
    """
    # 1 - random() is never 0, so the logarithm is always finite.
    lead = -load_time * beta * math.log(1 - random())
    return now + lead >= expires_at
