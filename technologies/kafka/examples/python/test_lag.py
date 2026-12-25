from lib.lag import LagSample, lag_in_time, lag_state


def samples(*points: tuple[int, int]) -> list[LagSample]:
    return [
        LagSample(at=index * 10, committed=committed, end=end)
        for index, (committed, end) in enumerate(points)
    ]


def test_a_small_lag_that_does_not_move_is_worse_than_a_large_one_that_shrinks() -> None:
    assert lag_state(samples((5, 6), (5, 7), (5, 8))) == "stuck"
    assert lag_state(samples((0, 90_000), (30_000, 91_000), (60_000, 92_000))) == "ok"
    assert lag_state(samples((0, 10), (5, 20), (10, 40))) == "behind"


def test_one_sample_cannot_show_that_a_group_is_stuck() -> None:
    assert lag_state(samples((5, 100))) == "ok"


def test_a_group_without_new_records_is_not_stuck() -> None:
    assert lag_state(samples((8, 8), (8, 8), (8, 8))) == "ok"


def test_lag_in_time_comes_from_the_moment_when_the_log_ended_at_the_committed_offset() -> None:
    seen = samples((0, 0), (0, 100), (50, 200))
    assert lag_in_time(seen) == 15, "offset 50 was the end after 5 of the 20 milliseconds"
    assert lag_in_time(samples((7, 7))) == 0
    assert lag_in_time(samples((3, 9), (4, 12))) is None, "the samples start too late"
