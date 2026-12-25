"""The message format of the TCP transport: the length, a `#` and the text."""

import re


def utf16_length(text: str) -> int:
    """JavaScript counts UTF-16 units. `len` counts letters and is wrong for an emoji."""
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def frame(text: str) -> str:
    return f"{utf16_length(text)}#{text}"


def read_frames(buffer: str, max_length: int) -> tuple[list[str], str]:
    """Return the complete messages and the rest. Give the rest back with the next chunk."""
    messages: list[str] = []
    while True:
        digits, mark, body = buffer.partition("#")
        if not re.fullmatch(r"[0-9]{0,15}", digits) or (mark and not digits):
            raise ValueError("A message must begin with its length.")
        size = int(digits or 0)
        if size > max_length:
            raise ValueError("The message is too long.")
        if not mark or utf16_length(body) < size:
            return messages, buffer
        units = body.encode("utf-16-le", "surrogatepass")
        messages.append(units[: 2 * size].decode("utf-16-le", "surrogatepass"))
        buffer = units[2 * size :].decode("utf-16-le", "surrogatepass")
