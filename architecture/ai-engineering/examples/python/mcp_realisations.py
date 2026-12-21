from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel, Field, ValidationError


def build_official_server() -> MCPServer:
    """Official mcp 2.4.0 server (FastMCP was renamed to MCPServer in v2)."""
    server = MCPServer("official-demo")

    @server.tool()
    def lookup_order(order_id: str) -> dict[str, str]:
        """Mock order lookup tool with no side effects."""
        return {"order_id": order_id, "status": "shipped"}

    return server


def host_allows_tool(tool_name: str, allowed_tools: frozenset[str]) -> bool:
    """The host policy is authoritative; MCP annotations are not authorization."""
    return tool_name in allowed_tools


class Plan(BaseModel):
    step: str = Field(min_length=1)
    budget: int = Field(ge=1, le=5)


def parse_plan_with_retry(raw_outputs: list[str], max_attempts: int = 3) -> tuple[Plan, int]:
    errors: list[ValidationError] = []
    for attempt, raw in enumerate(raw_outputs[:max_attempts], start=1):
        try:
            return Plan.model_validate_json(raw), attempt
        except ValidationError as exc:
            errors.append(exc)
    if not errors:
        raise ValueError("plan failed validation after 0 attempt(s)")
    raise ValueError(
        f"plan failed validation after {len(errors)} attempt(s); last error: {errors[-1]}"
    ) from errors[-1]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True)
class ModelTurn:
    stop_reason: str
    text: str | None = None
    tool_call: ToolCall | None = None


@dataclass
class Transcript:
    messages: list[dict[str, Any]] = field(default_factory=list)


class FakeModel:
    def __init__(self, turns: list[ModelTurn]) -> None:
        self._turns = turns
        self.calls = 0
        self.transcripts: list[list[dict[str, Any]]] = []

    def next_turn(self, transcript: Transcript) -> ModelTurn:
        self.transcripts.append([dict(message) for message in transcript.messages])
        if self.calls >= len(self._turns):
            raise RuntimeError("scripted model exhausted before max_steps")
        self.calls += 1
        return self._turns[self.calls - 1]


def run_agent_loop(
    model: FakeModel,
    tools: dict[str, Callable[[dict[str, Any]], str]],
    allowed_tools: frozenset[str],
    max_steps: int = 4,
) -> tuple[str, int, list[dict[str, Any]]]:
    """Raw Anthropic-style loop: handle stop_reason, tool_use, and tool_result pairs."""
    transcript = Transcript()
    for step in range(1, max_steps + 1):
        turn = model.next_turn(transcript)
        if turn.stop_reason == "end_turn":
            return turn.text or "", step, transcript.messages
        if turn.stop_reason != "tool_use" or turn.tool_call is None:
            raise ValueError(f"unsupported stop_reason: {turn.stop_reason}")
        call = turn.tool_call
        if not host_allows_tool(call.name, allowed_tools):
            raise PermissionError(f"tool not allowed: {call.name}")
        if call.name not in tools:
            raise KeyError(f"unknown tool: {call.name}")
        result = tools[call.name](call.arguments)
        transcript.messages.append(
            {"role": "assistant", "type": "tool_use", "id": call.id, "name": call.name}
        )
        transcript.messages.append(
            {"role": "user", "type": "tool_result", "tool_use_id": call.id, "content": result}
        )
    raise RuntimeError("step budget exceeded")
