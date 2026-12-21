"""Path-boundary validation for Module 13's path traversal defense."""

from __future__ import annotations

from pathlib import Path


def resolve_safe_path(base_dir: Path, user_supplied_path: str) -> Path:
    """Resolve ``user_supplied_path`` and guarantee it stays within ``base_dir``."""
    base = base_dir.resolve()
    target = (base / user_supplied_path).resolve()

    if not target.is_relative_to(base):
        raise PermissionError(f"Directory traversal detected: {user_supplied_path}")

    if not target.is_file():
        raise FileNotFoundError(f"File not found: {user_supplied_path}")

    return target


def read_safe_text(base_dir: Path, user_supplied_path: str) -> str:
    """Read a UTF-8 text file after enforcing the base-directory boundary."""
    return resolve_safe_path(base_dir, user_supplied_path).read_text(encoding="utf-8")
