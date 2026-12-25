import zlib

_M = 0x5BD1E995


def _to_signed_32(value: int) -> int:
    value &= 0xFFFFFFFF
    return value - 0x100000000 if value >= 0x80000000 else value


def _imul(left: int, right: int) -> int:
    return _to_signed_32(left * right)


def _unsigned_right_shift(value: int, shift: int) -> int:
    return (value & 0xFFFFFFFF) >> shift


def murmur2(data: bytes) -> int:
    result = _to_signed_32(0x9747B28C ^ len(data))
    blocks = len(data) >> 2

    for block in range(blocks):
        start = block * 4
        k = _imul(int.from_bytes(data[start : start + 4], "little", signed=True), _M)
        k = _imul(k ^ _unsigned_right_shift(k, 24), _M)
        result = _to_signed_32(_imul(result, _M) ^ k)

    tail = blocks * 4
    remaining = len(data) - tail
    if remaining == 3:
        result = _to_signed_32(result ^ data[tail + 2] << 16)
    if remaining >= 2:
        result = _to_signed_32(result ^ data[tail + 1] << 8)
    if remaining >= 1:
        result = _imul(result ^ data[tail], _M)

    result = _imul(result ^ _unsigned_right_shift(result, 13), _M)
    return _to_signed_32(result ^ _unsigned_right_shift(result, 15))


def murmur2_partition(key: bytes, partitions: int) -> int:
    return (murmur2(key) & 0x7FFFFFFF) % partitions


def unsigned_murmur2_partition(key: bytes, partitions: int) -> int:
    return (murmur2(key) & 0xFFFFFFFF) % partitions


def crc32_partition(key: bytes, partitions: int) -> int:
    return zlib.crc32(key) % partitions
