"""Changes to a document as JSON (RFC 7396)."""

type Json = None | bool | int | float | str | list[Json] | dict[str, Json]


def merge_patch(target: Json, patch: Json) -> Json:
    """Applies a change to a document. `None` removes a field, a missing field stays."""
    if not isinstance(patch, dict):
        return patch
    result = dict(target) if isinstance(target, dict) else {}
    for name, value in patch.items():
        if value is None:
            result.pop(name, None)
        else:
            result[name] = merge_patch(result.get(name), value)
    return result


def create_patch(before: dict[str, Json], after: dict[str, Json]) -> dict[str, Json]:
    """Finds the smallest change that makes `after` out of `before`."""
    patch: dict[str, Json] = {name: None for name in before if name not in after}
    for name, value in after.items():
        old = before.get(name)
        if isinstance(value, dict) and isinstance(old, dict):
            if inner := create_patch(old, value):
                patch[name] = inner
        elif value != old:
            patch[name] = value
    return patch
