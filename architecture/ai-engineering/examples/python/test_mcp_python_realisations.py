from __future__ import annotations

import asyncio
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import pytest
from fastmcp import Client as FastMCPClient
from fastmcp import FastMCP
from mcp.client import Client as OfficialClient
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


def test_official_mcp_server_lists_and_calls_safe_tool() -> None:
    allowed = frozenset({"lookup_order"})

    async def scenario() -> None:
        async with OfficialClient(build_official_server()) as client:
            listed = await client.list_tools()
            assert [tool.name for tool in listed.tools] == ["lookup_order"]
            if not host_allows_tool("lookup_order", allowed):
                raise PermissionError("tool not allow-listed")
            result = await client.call_tool("lookup_order", {"order_id": "ORD-1"})
            assert result.structured_content == {"order_id": "ORD-1", "status": "shipped"}

    asyncio.run(scenario())


def test_standalone_fastmcp_server_lists_and_calls_safe_tool() -> None:
    allowed = frozenset({"search_docs"})
    server = FastMCP("standalone-demo")

    @server.tool
    def search_docs(query: str) -> str:
        """Mock documentation search with no side effects."""
        return f"result:{query}"

    async def scenario() -> None:
        async with FastMCPClient(server) as client:
            listed = await client.list_tools()
            assert [tool.name for tool in listed] == ["search_docs"]
            if not host_allows_tool("search_docs", allowed):
                raise PermissionError("tool not allow-listed")
            result = await client.call_tool("search_docs", {"query": "retries"})
            assert result.data == "result:retries"

    asyncio.run(scenario())


def test_host_allowlist_blocks_tools_before_dispatch() -> None:
    allowed = frozenset({"lookup_order", "search_docs"})
    assert host_allows_tool("lookup_order", allowed) is True
    assert host_allows_tool("issue_refund", allowed) is False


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


def test_pydantic_structured_output_retry_is_bounded() -> None:
    plan, attempt = parse_plan_with_retry(
        ['{"step": "", "budget": 9}', '{"step": "retrieve", "budget": 3}']
    )
    assert attempt == 2
    assert plan.step == "retrieve"
    assert plan.budget == 3

    with pytest.raises(ValueError, match="failed validation") as exc_info:
        parse_plan_with_retry(['{"step": "", "budget": 3}', "not json"], max_attempts=2)
    assert isinstance(exc_info.value.__cause__, ValidationError)
    assert str(exc_info.value.__cause__) in str(exc_info.value)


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


def test_raw_loop_bounds_tool_calls_and_pairs_results() -> None:
    calls: list[dict[str, Any]] = []

    def lookup_order(arguments: dict[str, Any]) -> str:
        calls.append(arguments)
        return "shipped"

    model = FakeModel(
        [
            ModelTurn(
                stop_reason="tool_use",
                tool_call=ToolCall(
                    id="call-1", name="lookup_order", arguments={"order_id": "ORD-1"}
                ),
            ),
            ModelTurn(stop_reason="end_turn", text="Order ORD-1 is shipped."),
        ]
    )
    answer, steps, messages = run_agent_loop(
        model,
        {"lookup_order": lookup_order},
        frozenset({"lookup_order"}),
        max_steps=4,
    )
    assert answer == "Order ORD-1 is shipped."
    assert steps == 2
    assert calls == [{"order_id": "ORD-1"}]
    expected_messages = [
        {"role": "assistant", "type": "tool_use", "id": "call-1", "name": "lookup_order"},
        {"role": "user", "type": "tool_result", "tool_use_id": "call-1", "content": "shipped"},
    ]
    assert messages == expected_messages
    assert model.transcripts == [[], expected_messages]

    denied = FakeModel(
        [ModelTurn(stop_reason="tool_use", tool_call=ToolCall("call-2", "issue_refund", {}))]
    )
    with pytest.raises(PermissionError, match="tool not allowed"):
        run_agent_loop(denied, {}, frozenset({"lookup_order"}))

    unknown = FakeModel(
        [ModelTurn(stop_reason="tool_use", tool_call=ToolCall("call-4", "missing_tool", {}))]
    )
    with pytest.raises(KeyError, match="unknown tool"):
        run_agent_loop(unknown, {}, frozenset({"missing_tool"}))

    unsupported = FakeModel([ModelTurn(stop_reason="max_tokens")])
    with pytest.raises(ValueError, match="unsupported stop_reason"):
        run_agent_loop(unsupported, {}, frozenset())

    looping = FakeModel(
        [ModelTurn(stop_reason="tool_use", tool_call=ToolCall("call-3", "lookup_order", {}))] * 2
    )
    with pytest.raises(RuntimeError, match="step budget"):
        run_agent_loop(
            looping, {"lookup_order": lookup_order}, frozenset({"lookup_order"}), max_steps=1
        )

    exhausted = FakeModel([])
    with pytest.raises(RuntimeError, match="scripted model exhausted"):
        run_agent_loop(
            exhausted, {"lookup_order": lookup_order}, frozenset({"lookup_order"}), max_steps=1
        )
