from hypothesis import given
from hypothesis import strategies as st

from lib.slot_routing import ClusterClient, SlotServers


def test_a_client_asks_the_wrong_server_only_once_for_each_slot() -> None:
    servers = SlotServers()
    servers.assign(5, 1)
    client = ClusterClient(servers, 0)
    for i in range(10):
        client.write(5, f"w{i}")
    assert client.redirections == 1
    servers.start_migration(5, 2)
    client.write(5, "during")
    servers.finish_migration(5)
    client.write(5, "after")
    assert client.redirections == 2
    assert servers.data_of(5)[-2:] == ["during", "after"]


steps = st.lists(
    st.tuples(
        st.sampled_from(["write", "start", "finish", "cancel"]),
        st.integers(0, 1),
        st.integers(0, 2),
    ),
    max_size=60,
)


@given(steps)
def test_no_confirmed_write_is_lost_or_doubled_while_slots_move(
    actions: list[tuple[str, int, int]],
) -> None:
    servers = SlotServers()
    servers.assign(0, 0)
    servers.assign(1, 1)
    clients = [ClusterClient(servers, 0), ClusterClient(servers, 1)]
    written: list[list[str]] = [[], []]
    for i, (kind, slot, server) in enumerate(actions):
        match kind:
            case "write":
                clients[i % 2].write(slot, f"w{i}")
                written[slot].append(f"w{i}")
            case "start":
                servers.start_migration(slot, server)
            case "finish":
                servers.finish_migration(slot)
            case _:
                servers.cancel_migration(slot)
        assert servers.data_of(slot) == written[slot]
