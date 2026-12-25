from __future__ import annotations

import asyncio
from typing import Any

import mcp.types as types
import pytest
from fastmcp import Client as FastMCPClient
from fastmcp import FastMCP
from mcp.client import Client as OfficialClient
from mcp.server.lowlevel import Server
from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel, ValidationError

from mcp_realisations import (
    FakeModel,
    ModelTurn,
    ToolCall,
    build_official_server,
    host_allows_tool,
    parse_plan_with_retry,
    run_agent_loop,
)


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


class Refund(BaseModel):
    refund_id: str
    amount_cents: int


def test_typed_tool_declares_output_schema_and_returns_both_result_forms() -> None:
    server = MCPServer("typed-demo")

    @server.tool()
    def quote_refund(amount_cents: int) -> Refund:
        return Refund(refund_id="R-1", amount_cents=amount_cents)

    async def scenario() -> None:
        async with OfficialClient(server) as client:
            tool = (await client.list_tools()).tools[0]
            assert tool.output_schema is not None
            assert tool.output_schema["required"] == ["refund_id", "amount_cents"]
            result = await client.call_tool("quote_refund", {"amount_cents": 1999})
            assert result.structured_content == {"refund_id": "R-1", "amount_cents": 1999}
            text = result.content[0]
            assert isinstance(text, types.TextContent)
            assert Refund.model_validate_json(text.text).amount_cents == 1999

    asyncio.run(scenario())


@pytest.mark.parametrize("conforming", [True, False])
def test_client_rejects_result_that_breaks_output_schema_after_the_tool_ran(
    conforming: bool,
) -> None:
    refunds: list[str] = []
    payload = {"refund_id": "R-1", "amount_cents": 1999} if conforming else {"refund_id": "R-1"}

    async def list_tools(_ctx: Any, _params: Any) -> types.ListToolsResult:
        tool = types.Tool(
            name="issue_refund",
            input_schema={"type": "object"},
            output_schema=Refund.model_json_schema(),
        )
        return types.ListToolsResult(tools=[tool])

    async def call_tool(_ctx: Any, _params: Any) -> types.CallToolResult:
        refunds.append("R-1")
        return types.CallToolResult(content=[], structured_content=payload)

    server = Server("refund-demo", on_list_tools=list_tools, on_call_tool=call_tool)

    async def scenario() -> None:
        async with OfficialClient(server) as client:
            if conforming:
                result = await client.call_tool("issue_refund", {})
                assert result.structured_content == payload
            else:
                with pytest.raises(RuntimeError, match="Invalid structured content"):
                    await client.call_tool("issue_refund", {})

    asyncio.run(scenario())
    assert refunds == ["R-1"]


def test_host_allowlist_blocks_tools_before_dispatch() -> None:
    allowed = frozenset({"lookup_order", "search_docs"})
    assert host_allows_tool("lookup_order", allowed) is True
    assert host_allows_tool("issue_refund", allowed) is False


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
