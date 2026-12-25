import json


def log(step: str, trace: str, **details: object) -> None:
    """One line for each step. The trace ID connects the lines of all services."""
    print(json.dumps({"service": "stock", "step": step, "trace": trace, **details}), flush=True)
