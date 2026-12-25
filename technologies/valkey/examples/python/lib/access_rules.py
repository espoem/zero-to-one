import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal

Access = Literal["R", "W"]


@dataclass(frozen=True, slots=True)
class CommandInfo:
    categories: tuple[str, ...]
    access: Access


def matches(pattern: str, text: str) -> bool:
    """`*` stands for any text, `?` for one character."""
    p = t = retry = 0
    star = -1
    while t < len(text):
        # invariant: pattern[:p] matches text[:t]
        sign = pattern[p : p + 1]
        if sign == "*":
            star, retry = p, t
            p += 1
        elif sign in ("?", text[t]):
            p += 1
            t += 1
        elif star >= 0:
            # Let the last star take one more character.
            retry += 1
            t, p = retry, star + 1
        else:
            return False
    return not pattern[p:].strip("*")


class Permissions:
    """The rules of one user or role, in the words of ACL SETUSER.

    Example: `~app:* +@read -keys`.
    """

    def __init__(self, rules: str) -> None:
        self._commands: list[str] = []
        self._keys: list[tuple[str, str]] = []
        for rule in rules.split():
            if limited := re.fullmatch(r"(?:%(R|W|RW))?~(.*)", rule):
                self._keys.append((limited[1] or "RW", limited[2]))
            elif rule[0] in "+-":
                self._commands.append(rule)
            else:
                raise ValueError(f"unknown rule {rule}")

    def allows(self, name: str, info: CommandInfo, keys: Iterable[str]) -> bool:
        return self._allows_command(name, info) and all(
            any(info.access in access and matches(pattern, key) for access, pattern in self._keys)
            for key in keys
        )

    def _allows_command(self, name: str, info: CommandInfo) -> bool:
        """The last rule that names the command or one of its categories decides."""
        names = {name, "@all", *(f"@{category}" for category in info.categories)}
        last = next((rule for rule in reversed(self._commands) if rule[1:] in names), "-")
        return last.startswith("+")


def is_allowed(
    sets: Iterable[Permissions], name: str, info: CommandInfo, keys: Iterable[str]
) -> bool:
    """A user may do what its own rules or one of its roles allow. Parts of two do not add up."""
    keys = list(keys)
    return any(rules.allows(name, info, keys) for rules in sets)
