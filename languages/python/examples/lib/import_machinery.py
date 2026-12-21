"""Pure model of the import cache, finder, and loader protocol for Module 07."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass
class ModuleObject:
    """A module record; ``initialized`` is false while exec_module runs."""

    name: str
    attrs: dict[str, object] = field(default_factory=dict)
    initialized: bool = False


@dataclass(frozen=True)
class ModuleSpec:
    """A resolved module specification returned by a meta-path finder."""

    name: str
    loader: Callable[[ModuleObject, dict[str, ModuleObject]], None]


def import_module(
    name: str,
    find_spec: Callable[[str], ModuleSpec | None],
    sys_modules: dict[str, ModuleObject],
) -> ModuleObject:
    """Resolve and execute ``name`` following CPython's import order."""
    if name in sys_modules:
        return sys_modules[name]

    spec = find_spec(name)
    if spec is None:
        raise ModuleNotFoundError(f"No module named {name!r}")

    module = ModuleObject(name)
    sys_modules[name] = module
    try:
        spec.loader(module, sys_modules)
    except BaseException:
        sys_modules.pop(name, None)
        raise

    module.initialized = True
    return module
