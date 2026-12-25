SLOTS = 16_384


def crc16(data: bytes) -> int:
    """CRC-16/XMODEM: polynomial 0x1021, start value 0."""
    crc = 0
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = (crc << 1) ^ 0x1021 if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return crc


def hash_tag(key: str) -> str:
    """The part of the key that decides about the slot: the first `{…}` if it is not empty."""
    _, opened, rest = key.partition("{")
    tag, closed, _ = rest.partition("}")
    return tag if opened and closed and tag else key


def key_slot(key: str) -> int:
    return crc16(hash_tag(key).encode()) % SLOTS
