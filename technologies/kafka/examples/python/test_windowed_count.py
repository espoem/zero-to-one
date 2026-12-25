from hypothesis import given
from hypothesis import strategies as st

from lib.windowed_count import WindowCount, WindowedCount


def test_a_record_that_arrives_late_but_within_the_grace_period_is_counted() -> None:
    windows = WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 65)
    assert windows.add("Brno", 55) == WindowCount("Brno", 0, 2)
    assert windows.take_closed() == []


def test_a_record_after_the_grace_period_is_dropped() -> None:
    windows = WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 70)
    assert windows.add("Brno", 55) is None
    assert windows.take_closed() == [WindowCount("Brno", 0, 1)]


def test_one_record_with_a_time_in_the_future_closes_the_earlier_windows_of_all_keys() -> None:
    windows = WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 100_000)
    assert windows.add("Praha", 51) is None, "another key is affected too"


def test_the_last_window_stays_open_until_a_newer_record_arrives() -> None:
    windows = WindowedCount(60, 10)
    windows.add("Brno", 50)
    assert windows.take_closed() == []
    windows.add("Praha", 70)
    assert windows.take_closed() == [WindowCount("Brno", 0, 1)]


_record = st.tuples(st.sampled_from(("a", "b")), st.integers(min_value=0, max_value=100))


@given(
    st.lists(_record),
    st.integers(min_value=1, max_value=20),
    st.integers(min_value=0, max_value=20),
)
def test_final_counts_are_correct_and_each_window_is_closed_once(
    records: list[tuple[str, int]],
    size: int,
    grace: int,
) -> None:
    windows = WindowedCount(size, grace)
    accepted: list[tuple[str, int]] = []
    final: list[WindowCount] = []
    latest = 0
    for key, timestamp in records:
        latest = max(latest, timestamp)
        start = (timestamp // size) * size
        update = windows.add(key, timestamp)
        assert (update is not None) == (start + size + grace > latest)
        if update is not None:
            accepted.append((key, start))
        final.extend(windows.take_closed())
    for item in final:
        assert item.count == accepted.count((item.key, item.start))
    assert len({(item.key, item.start) for item in final}) == len(final)
