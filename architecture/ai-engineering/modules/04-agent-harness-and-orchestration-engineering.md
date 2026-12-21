# Module 04: Agent Harness & Orchestration Engineering

An autonomous LLM without deterministic containment is a non-terminating cost and security liability. Production agents achieve reliability not by hoping the model stays on track, but by wrapping the reasoning model inside an **Agent Harness** — a deterministic runtime envelope enforcing budgets, sandboxing, typed tool contracts, memory retrieval, checkpointed execution, and human-in-the-loop interrupts.

> [!NOTE]
> **Cross-Track Ownership.** Bounded loop termination caps ($S_{\max}, K_{\max}, T_{\max}, C_{\max}$), SHA-256 cycle detection, and the Validator Sandwich are introduced in [`system-design` Module 25](../../system-design/modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping). This module owns the full **Agent Harness**, **Loop Engineering**, **Tool Design**, **Memory Architecture**, **Model Context Protocol (MCP 2026-07-28)**, **LangGraph 1.x** orchestration, multi-agent topologies, and HITL control-plane patterns.

![Bounded Agent Harness & MCP Architecture](../assets/agent-harness-animated.svg)

---

## 1. Harness Engineering & Loop Engineering

### 1.1 Harness Anatomy

The **Harness** owns everything _except_ token generation:

```
User Goal ─▶ Harness (AuthZ, Budgets, Sandbox, Checkpointer)
               │
               ▼
         Agent Loop (Plan ─▶ Act ─▶ Observe ─▶ Learn & Compact)
               │                                     ▲
               ▼                                     │
      Tools + MCP Resources + Memory ────────────────┘
               │
               ▼
          Task Output + OTel GenAI Trace + 8 Metrics
```

Before every model or tool invocation, the harness verifies five invariants: (1) remaining step budget $S \le S_{\max}$, (2) remaining tool-call budget $K \le K_{\max}$, (3) cumulative spend $C \le C_{\max}$, (4) wall-clock deadline $t < T_{\max}$, and (5) `SHA-256(toolName + canonicalArgs)` has not repeated beyond the cycle threshold.

### 1.2 Loop Engineering (`Goal → Plan → Act → Observe → Learn`)

1. **Plan**: Assemble budgeted context (system policy + tool schemas + retrieved memory + compacted history) and elicit a structured next action or terminal answer.
2. **Act**: Validate arguments against the tool schema, check `principal.allowedTools`, and execute with an explicit timeout and `idempotencyKey`.
3. **Observe**: Parse tool output, handle MCP `isError: true` or `resultType: "input_required"`, and truncate oversized raw payloads before re-injecting them into context (preventing quadratic prefill blowup).
4. **Learn & Compact**: Persist durable step checkpoints, trigger progressive context compaction once token occupancy crosses `~70%–80%`, and write distilled episodic/procedural facts to long-term memory upon completion.

**Agent-loop context growth:** without compaction, if each step re-sends an initial prefix $T_0$ plus a constant incremental transcript $\Delta$, total input tokens over $S$ steps are $\sum_{k=0}^{S-1}(T_0 + k\Delta) = S T_0 + \Delta S(S-1)/2$ — quadratic in $S$ (`10` steps at $T_0=\Delta=2{,}000$ consume `110,000` input tokens, not `20,000`). Compaction (step 4 above) caps or resets the effective history, so the quadratic formula describes an uncompacted loop, not a compacted one; [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) checks the closed form against the per-step sum.

<!-- algorithm: RUN_BOUNDED_AGENT_LOOP lib=../examples/lib/02-agent-harness-core.ts#runBoundedAgentLoopWith -->

```text
RUN_BOUNDED_AGENT_LOOP(hash_action, budget, allowed_tools, plan, checkpoint, approved_hashes)
1  (steps, tools, cost, elapsed, start) ← INIT_FROM(checkpoint)
2  seen ← empty map from action_hash to count
3  for idx ← start to |plan| - 1
4      // invariant: steps ≤ budget.maxSteps, tools ≤ budget.maxTools, cost ≤ budget.maxCostUsd, elapsed ≤ budget.maxDurationMs
5      a ← plan[idx]
6      if steps ≥ budget.maxSteps: return STOP("STEP_BUDGET_EXHAUSTED")
7      if cost + a.stepCostUsd > budget.maxCostUsd: return STOP("COST_BUDGET_EXHAUSTED")
8      if elapsed + a.durationMs > budget.maxDurationMs: return STOP("DEADLINE_EXCEEDED")
9      h ← hash_action(a.toolName, a.args)
10     if a.kind == "hitl_pause" or (a.requiresApproval and h ∉ approved_hashes):
11         return INTERRUPT(checkpoint=(idx, steps, tools, cost, elapsed, pendingActionHash=h))
12     steps ← steps + 1; cost ← cost + a.stepCostUsd; elapsed ← elapsed + a.durationMs
13     if a.kind == "finish": return COMPLETED()
14     if tools ≥ budget.maxTools: return STOP("TOOL_BUDGET_EXHAUSTED")
15     if a.toolName ∉ allowed_tools: continue
16     seen[h] ← seen.get(h, 0) + 1
17     if seen[h] > budget.cycleThreshold: return STOP("CYCLE_DETECTED")
18     tools ← tools + 1
19 return STOP("PLAN_EXHAUSTED")
```

The invariant holds before and after every step because step, cost, and deadline checks execute strictly _before_ incrementing budgets or invoking approval-gated work, while tool budget checks execute _before_ incrementing `tools`; the loop terminates in at most `budget.maxSteps` iterations (bounded by `|plan|` and `budget.maxSteps`). Time complexity is $O(|P|)$ for plan length $|P|$ (assuming $O(1)$ canonical hashing per bounded arg payload); space complexity is $O(U)$ for unique action hashes $U$.

**Optimizations:** Checking budgets before dispatching each step avoids paying for an overrun call before terminating, while canonicalizing and hashing `(toolName, sortedArgs)` detects identical cycles in $O(1)$ amortized lookup time; the trade-off is requiring every step to supply an upper-bound `stepCostUsd` estimate (actual token billing can still deviate if providers bill post-hoc) and persisting `seen` counts across crashes if cycle detection must survive resume. Implemented in [`examples/lib/02-agent-harness-core.ts`](../examples/lib/02-agent-harness-core.ts) (`runBoundedAgentLoopWith`).

---

## 2. Tool Design & Memory Architecture

### 2.1 Tool Contract Design

Poorly designed tools cause more agent failures than weak models. Enforce four engineering rules:

- **Explicit Units & Flat Schemas**: Name fields `timeout_ms`, `refund_cents`, and `start_iso8601` instead of ambiguous `timeout` or `amount`; keep schemas flat with `additionalProperties: false`.
- **Idempotency & Safe Retries**: Mutating tools must accept an `idempotency_key` so transient network retries never double-charge or duplicate tickets.
- **Model-Recoverable Error Surfaces**: Return structured hints (`{ isError: true, code: "NOT_FOUND", hint: "Verify order_id format ORD-XXXX" }`) rather than opaque HTTP 500 strings or stack traces.
- **Read/Write Separation**: Split read-only lookup tools from mutating tools so authorization and HITL gates wrap writes cleanly.

### 2.2 Memory Architecture

```mermaid
flowchart LR
  Q["Current Query / Goal"] --> Ret["Retrieve Relevant Memories"]
  EP["Episodic Store (Past Runs & Failures)"] --> Ret
  SEM["Semantic Store (User / Domain Facts)"] --> Ret
  PROC["Procedural Store (Skills & Tool Patterns)"] --> Ret
  Ret -->|"Top-K Relevant Content (Token-Budgeted)"| Ctx["Context Window"]
  ST["Short-Term Thread Checkpointer + Compaction"] --> Ctx
  Ctx --> Gen["Generate Next Action / Response"]
  Gen -.->|"checkpoint and tool-pair-safe compact"| ST
  Gen -.->|"distill outcomes"| EP
```

| Memory Tier | Persistence Scope | Contents | Retrieval & Hygiene Rule |
| :-- | :-- | :-- | :-- |
| **Short-Term (Working)** | Single thread / session | Recent turns, tool outputs, plan state | Checkpointed per superstep; compact old tool outputs into concise summaries to bound prefill cost |
| **Episodic** | Cross-session (`BaseStore`) | Past trajectories, root-cause fixes, escalations | Retrieve by task similarity; tag with outcome (`success`/`failed`) so agents avoid repeating failed paths |
| **Semantic** | Cross-session (`BaseStore`) | Verified entity preferences, org facts, invariants | Must carry provenance, timestamp, and tenant isolation to block memory poisoning (`ASI06`) |
| **Procedural** | Cross-session / Repo | Verified workflows, reusable tool-call templates | Version-controlled and tested rather than blindly self-modified in production |

#### Tool-Pair Compaction Invariant

Trimming or summarising history must preserve message validity. For any history containing assistant `tool_use` blocks and matching user `tool_result` blocks, a compaction transform must never emit an orphaned `tool_result` whose originating `tool_use` was dropped, must never leave a completed `tool_use` without its matching `tool_result`, and must preserve the **trailing in-flight assistant turn** that is legitimately awaiting its result (one unpaired `tool_use`, or a parallel batch from that final assistant turn, only at the tail; parallel calls in one message must all be kept together with their results). Drop or summarise complete pairs atomically, or replace both sides with a derived summary message; never apply a raw last-N-message slice. Post-compaction replay is therefore a valid complete-pair sequence, not necessarily a prefix of the original transcript. The invariant is paired with the step-budget proof in [`system-design` M25 §4.4](../../system-design/modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping) and verified in [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts), including parallel blocks, a pending tail, duplicate ids, and out-of-order results. A minimal counterexample is the slice `[tool_use(a), tool_result(a), tool_use(b), tool_result(b)]` trimmed by a raw last-1-message cut: it keeps only `tool_result(b)` and creates an orphan; a last-2-message cut keeps the complete `b` pair and is valid, while a history ending in `tool_use(b)` must keep that pending use until its result arrives. Key design consequence: measure the safe window in complete tool pairs plus the pending tail, never raw message count.

<!-- algorithm: COMPACT_TOOL_PAIRS lib=../examples/lib/06-production-patterns.ts#compactToolPairs -->

```text
COMPACT_TOOL_PAIRS(history, keep_pairs)
1  result ← deep-copy message block arrays from history
2  all_uses ← [block.id for msg in result, block in msg if block.type == "tool_use"]
3  all_results ← {block.toolUseId for msg in result, block in msg if block.type == "tool_result"}
4  complete_ids ← [id for id in all_uses if id ∈ all_results]
5  pending_id ← first id in all_uses with id ∉ all_results (if any)
6  while |complete_ids| > keep_pairs
7      // invariant: every evicted id removes both its tool_use and matching tool_result atomically, and pending_id remains in result
8      oldest ← POP_FRONT(complete_ids)
9      for i ← |result| - 1 downto 0
10         result[i].blocks ← [b for b in result[i].blocks if b.id ≠ oldest and b.toolUseId ≠ oldest]
11         if result[i].blocks is empty: REMOVE(result, i)
12 if pending_id exists and pending_id not in result: error "dropped pending tool_use"
13 return result
```

Because `complete_ids` contains only matched pairs and each iteration deletes _both_ `b.id == oldest` and `b.toolUseId == oldest` across all messages, no orphan `tool_result` or unmatched completed `tool_use` is ever created, and the trailing pending `tool_use` stays untouched; the loop finishes after `max(0, |complete_ids| - keep_pairs)` evictions. Time complexity is $O(P \cdot B)$ in evicted pairs $P$ and total blocks $B$; space complexity is $O(B)$.

**Optimizations:** Filtering backwards from `|result| - 1` down to `0` lets empty messages be spliced safely without shifting unvisited indices, and collecting `all_results` into a hash set makes pair classification $O(1)$ per block; the trade-off is $O(P \cdot B)$ worst-case block scanning when compacting huge uncompacted histories (batching evicted IDs into one `Set` pass reduces time to $O(B)$ at the expense of allocating that set). Implemented in [`examples/lib/06-production-patterns.ts`](../examples/lib/06-production-patterns.ts) (`compactToolPairs`).

---

## 3. Model Context Protocol (MCP 2026-07-28)

MCP (verified against spec **2026-07-28**, TypeScript SDK `1.32.2`, official Python SDK `2.4.0`, standalone FastMCP `4.2.10`) standardizes how AI applications connect models to external tools, resources, and prompts over **stateless JSON-RPC 2.0**.

### 3.1 Host–Client–Server Isolation Topology

- **Host**: Single coordinator process owning user consent, security policy, and $N$ client connections.
- **Client**: Maintains a strict **1:1 connection** with one server.
- **Server**: Exposes **Tools** (`tools/list`, `tools/call`), **Resources** (`resources/list`, `resources/templates/list`, `resources/read`), and **Prompts** (`prompts/list`, `prompts/get`). Servers **must not** observe the full conversation history or communicate directly with peer servers.

### 3.2 Wire Envelope, MRTR (`input_required`), and 2026-07-28 Changes

1. **Stateless `_meta` Envelope**: Every JSON-RPC 2.0 request carries `_meta` containing `io.modelcontextprotocol/protocolVersion` (required), `clientInfo`, `clientCapabilities` (required), and optional `logLevel` plus W3C `traceparent`/`tracestate`/`baggage`. Missing required metadata returns `-32602` + HTTP `400`.
2. **Reserved MCP Error Codes**: `-32020` `HeaderMismatch`, `-32021` `MissingRequiredClientCapability`, `-32022` `UnsupportedProtocolVersion` (JSON-RPC core uses `-32700…-32603`; `-32002` resource-not-found is retired, though clients should still accept it).
3. **Multi-Round-Trip Requests (MRTR)**: Results carry `resultType`: `"complete"` (default if omitted) or `"input_required"`. Returning `"input_required"` with `requestState` drives MRTR (pairing with `elicitation/create` in form or URL mode); the client's retry sends `inputResponses` + `requestState` and **must** allocate a fresh JSON-RPC `id`.
4. **2026-07-28 Spec Deltas & Security Rules**:
   - **Deprecated**: `sampling`, `roots`, and `logging` capabilities are deprecated in favor of host-controlled flows.
   - **New**: `server/discover`, unified `subscriptions/listen` (replaces `resources/subscribe`), response caching (`ttlMs`, `cacheScope`), and extensions (`Tasks`, `Skills`, `MCP Apps`).
   - **Deterministic Caching**: `tools/list` must return tools in deterministic order across pagination pages so prompt prefix caches stay intact.
   - **Schema & Handle Security**: JSON Schema defaults to **2020-12**; servers must **never** auto-dereference remote `$ref` URIs (SSRF/DoS) and must bound `anyOf`/`$defs` recursion depth. Because MCP is per-request stateless, stateful operations must issue **explicit opaque handles** whose authorization is re-validated on every call with a bounded TTL. Tool annotations (`readOnlyHint`, `destructiveHint`) are **untrusted** unless the server itself is trusted.

### 3.3 MCP Transports, Remote OAuth 2.1 (RFC 9728), A2A & Dynamic Tool Search

- **MCP Transports (`stdio` vs. Streamable HTTP)**: Local developer integrations use **`stdio`** (child process inheriting host env). Remote networked servers use **Streamable HTTP** (replacing legacy split HTTP+SSE), supporting stateless horizontal load balancing over standard HTTP POST with optional SSE response streaming.
- **Remote MCP Authentication (OAuth 2.1 + RFC 9728)**: Remote MCP servers act as **OAuth 2.1 Resource Servers** enforcing **PKCE (`S256`)** and **Resource Indicators (`RFC 8707`)**. On an unauthenticated call, the server returns `HTTP 401 Unauthorized` with `WWW-Authenticate: Bearer resource_metadata="https://<host>/.well-known/oauth-protected-resource"` (**RFC 9728** Protected Resource Metadata), allowing the MCP client to discover the trusted Authorization Server (`RFC 8414`) dynamically without hardcoded secrets.
- **A2A (Agent2Agent) Protocol vs. MCP**: Governed under the Linux Foundation's Agentic AI Foundation, **A2A** complements MCP rather than replacing it: **MCP** connects an agent to _tools, resources, and prompts_, whereas **A2A** connects _opaque autonomous agents_ across vendor or framework boundaries. An A2A server publishes an **Agent Card** at `/.well-known/agent-card.json` declaring its identity, skills, HTTPS service endpoints (JSON-RPC / gRPC / HTTP+JSON), and auth schemes; peer agents delegate stateful async tasks (`submitted → working → input-required → completed`) without ever seeing each other's internal prompts, memory, or private tools.
- **Dynamic Tool Search (Deferred Tool Loading)**: Injecting `50–200+` tool JSON Schemas into every system prompt consumes `10k–40k` tokens per turn and degrades tool-selection accuracy. Expose a lightweight `tool_search` meta-tool (or hybrid index over tool descriptions) that dynamically loads only the `top-K` (`5–10`) task-relevant tool schemas into context while keeping the static tool prefix stable where possible. See [`examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) for executable proofs of A2A Agent Card validation, MCP RFC 9728 discovery parsing, and dynamic tool search.

### 3.4 Code Execution with MCP (Progressive Disclosure and Filtered Results)

Instead of exposing every MCP tool schema directly to the model, a harness can present each MCP tool as a typed function/file in a sandboxed code-execution environment and let the agent write code that calls those functions (the code-execution / CodeAct pattern; see Anthropic Engineering, _Code execution with MCP_, 2025-11-04). Two context bottlenecks motivate it: tool-definition overload and intermediate tool results passing through the model.

- **Mechanism:** the harness generates a filesystem tree of tool wrappers; the model inspects only the wrappers it needs, calls them in code, filters/aggregates large results inside the execution environment, and returns only explicitly logged summaries to the prompt. State can persist in workspace files and reusable functions ("skills") across runs.
- **Context boundary:** this pattern reduces token cost and composition friction; it does not reduce the sandbox's own cost, and it does not authorize actions. Executing model-generated code requires a sandbox with resource limits, egress controls, least-privilege credentials, and monitoring.
- **Security boundary:** host-side tool allowlists, HITL approvals for writes, MCP schema hardening, and audit logging remain authoritative; the sandbox is a containment layer, not a grant of permission.

Cross-link the CodeAct vocabulary in [Module 09](09-ai-engineering-vocabulary.md). The context-filtering test is in [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts).

### 3.5 Python Realisations: Official MCP SDK, Standalone FastMCP, and Bounded Loop

Version currency matters here: official Python SDK `mcp 2.4.0` renamed the high-level `FastMCP` class to **`MCPServer`** (`from mcp.server.mcpserver import MCPServer`) and supplies an in-memory `Client(server)` for offline tests (`from mcp.client import Client`). The separately maintained **FastMCP `4.2.10`** package still exposes `from fastmcp import FastMCP, Client` with the decorator surface shown in many tutorials. Both are pinned and exercised by [`examples/python/test_mcp_python_realisations.py`](../examples/python/test_mcp_python_realisations.py); the official SDK is the default for new code, while the standalone package remains useful for client-side helpers and its own application layer.

Official SDK (`mcp 2.4.0`) server with an in-process client and a side-effect-free mock tool:

```python
from mcp.client import Client
from mcp.server.mcpserver import MCPServer

def host_allows_tool(tool_name: str, allowed_tools: frozenset[str]) -> bool:
    return tool_name in allowed_tools

ALLOWED_TOOLS = frozenset({"lookup_order"})

server = MCPServer("orders-demo")

@server.tool()
def lookup_order(order_id: str) -> dict[str, str]:
    """Return a mock order status without network I/O."""
    return {"order_id": order_id, "status": "shipped"}

async def demo() -> None:
    async with Client(server) as client:
        if not host_allows_tool("lookup_order", ALLOWED_TOOLS):
            raise PermissionError("tool not allow-listed")
        result = await client.call_tool("lookup_order", {"order_id": "ORD-1"})
        assert result.structured_content == {"order_id": "ORD-1", "status": "shipped"}
```

Standalone FastMCP (`4.2.10`) uses the same function-first pattern and the same host allow-list check:

```python
from fastmcp import Client, FastMCP

def host_allows_tool(tool_name: str, allowed_tools: frozenset[str]) -> bool:
    return tool_name in allowed_tools

ALLOWED_TOOLS = frozenset({"search_docs"})

mcp = FastMCP("docs-demo")

@mcp.tool
def search_docs(query: str) -> str:
    """Return a deterministic placeholder search result."""
    return f"result:{query}"

async def demo() -> None:
    async with Client(mcp) as client:
        if not host_allows_tool("search_docs", ALLOWED_TOOLS):
            raise PermissionError("tool not allow-listed")
        result = await client.call_tool("search_docs", {"query": "retries"})
        assert result.data == "result:retries"
```

In both frameworks the server advertises tool schemas (and any annotations it chooses to publish), but the **host** owns authorization: check the tool name against an allow-list (the test file's `host_allows_tool`) before dispatch, treat `readOnlyHint`/`destructiveHint` as untrusted unless the server itself is trusted, and keep mutating tools behind explicit HITL approval. The example tools publish no annotations, so the host allow-list is the only authorization boundary in every test path: both MCP client tests check `host_allows_tool` before `call_tool`, as does the bounded loop. The loop contract (`stop_reason == "tool_use"` leads to executing at most one allow-listed tool and appending a paired `tool_result`; `stop_reason == "end_turn"` returns; every other reason fails closed; `max_steps` is a hard ceiling) is demonstrated in the same test file with a recording fake transport that asserts the exact tool-use/tool-result pairing, denial of unlisted tools, unknown-tool failure, unsupported-stop-reason failure, and step-budget exhaustion, so no live model or network call is required.

---

## 4. Orchestration Patterns, LangGraph 1.x & Multi-Agent Systems

### 4.1 Choosing the Right Orchestration Topology

```
User ─▶ Orchestrator (Router / Supervisor / Graph)
           ├──▶ Specialized Agent A (Research)
           ├──▶ Specialized Agent B (SQL / Data)
           └──▶ Specialized Agent C (Verifier)
                     │
                     ▼
            Aggregated Result
```

| Pattern | Control Flow | Best Use Case | Primary Risk |
| :-- | :-- | :-- | :-- |
| **Prompt Chaining / Pipeline** | Fixed DAG `A → B → C` | Predictable ETL, translate-then-verify, structured doc extraction | Rigid; cannot skip or loop on surprises |
| **Semantic Router** | Classifier dispatches to 1 of $K$ specialists | Customer support triage (billing vs. tech vs. legal) | Misrouting errors compound if no fallback path exists |
| **Parallel Scatter–Gather** | Fan-out $N$ workers, merge results | Multi-source RAG, multi-perspective code review | Tail latency governed by slowest worker + conflict merge |
| **Orchestrator–Worker** | Dynamic planner spawns sub-tasks at runtime | Open-ended research, multi-file code edits | Runaway fan-out if sub-agent spawning lacks depth/count caps |
| **Evaluator–Optimizer (Bounded Reflection)** | Generator drafts; an independent critic evaluates; loop until pass or budget exhaustion | Code repair, rubric-graded writing, structured extraction with a deterministic checker | Self-approval without an independent critic; unbounded iteration without a hard stop |
| **Multi-Agent Supervisor** | Coordinator delegates to isolated-context specialists | Large tasks whose tool outputs would overflow one context window | Inter-agent telephone-game drift & duplicated token spend |

#### 4.1.1 Evaluator–Optimizer Mechanics and Failure Modes

The evaluator–optimizer loop is bounded repair, not open-ended reflection:

<!-- algorithm: EVALUATOR_OPTIMIZER lib=../examples/lib/06-production-patterns.ts#runEvaluatorOptimizer -->

```text
EVALUATOR_OPTIMIZER(objective, initial_draft, generate, evaluate, max_iter)
1  if max_iter < 1: error "max_iter must be >= 1"
2  draft ← initial_draft; total_calls ← 1
3  for iteration ← 1 to max_iter
4      // invariant: 1 ≤ iteration ≤ max_iter, total_calls ≤ iteration, and no accepted draft has bypassed evaluate()
5      verdict ← evaluate(objective, draft)
6      if verdict.passed: return (passed=true, draft, iteration, total_calls)
7      if iteration == max_iter: break
8      next ← generate(objective, draft, verdict.feedback)
9      total_calls ← total_calls + 1
10     if next == draft: break
11     draft ← next
12 return (passed=false, draft, max_iter, total_calls)
```

The invariant holds at each iteration top because the `iteration == max_iter` guard breaks _before_ invoking `generate`, capping regenerations at `max_iter - 1` and evaluations at `max_iter`, while returning `passed = true` occurs strictly after `evaluate` approves `draft`. Time complexity is $O(\mathit{maxIter} \cdot (C_{\text{eval}} + C_{\text{gen}}))$; space complexity is $O(|draft|)$.

**Optimizations:** Stopping immediately on `next == draft` saves redundant evaluation calls when a generator stalls, and breaking before regeneration on the final iteration eliminates wasted generation tokens whose output would never be evaluated; the trade-off is that exact string equality misses A→B→A oscillation across two distinct drafts, which requires keeping a bounded visited-draft hash set. Implemented in [`examples/lib/06-production-patterns.ts`](../examples/lib/06-production-patterns.ts) (`runEvaluatorOptimizer`).

The critic must be **independent of the generator's blind spot**: a deterministic checker/test suite or rubric, a different model family, or a blinded rubric is a strong critic; re-prompting the same model with "critique and improve" is the weak form and does not remove correlated blind spots. Rubric thresholds must be explicit before the loop starts, and the loop shares the hard ceilings in [`system-design` M25 §4.4](../../system-design/modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping) (`S_max`, `C_max`, wall-clock). Failure modes: **oscillation** (fixing criterion A breaks B; detect repeated drafts or verdicts), **false reject** (an overly strict critic rejects acceptable drafts forever and burns budget), **critic injection** (untrusted generator output attempts to manipulate the critic prompt; isolate data from instructions and require structured verdicts), and **self-approval** (same-model critic with no external signal). [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) proves early acceptance, hard `maxIter` enforcement, early termination when the draft stops changing, and rejection of non-positive budgets.

### 4.2 LangGraph 1.x Runtime Mechanics

**LangGraph** (`1.2.24` Python / `1.7.5` `@langchain/langgraph`) models stateful workflows as directed cyclic graphs executed via **Pregel / Bulk Synchronous Parallel (BSP) supersteps**:

- **`StateGraph(State)`**: Nodes read shared typed state channels and return partial updates merged via **reducers** (e.g., appending messages or reducing counts deterministically across parallel branches).
- **Dynamic Control (`Send` & `Command`)**: `Send(node, payload)` fans out dynamic parallel map-reduce branches (ideal for GraphRAG or per-file sub-tasks), while `Command(goto=..., update=...)` unifies state mutation and conditional routing inside a single node return.
- **Durable Execution**: Compiling with a checkpointer (`langgraph-checkpoint>=4.3.0`, configuring `durability="exit"|"async"|"sync"`) snapshots state at superstep boundaries for crash recovery, time-travel replay, and cross-thread `BaseStore` persistence.

---

## 5. Human-in-the-Loop (HITL) Design

High-stakes actions (database mutations, financial refunds, external emails, production deployments) require deterministic pause-and-verify gates rather than probabilistic confidence checks:

- **Graph Interrupts**: Calling `interrupt(payload)` inside a LangGraph node checkpoints exact graph state and halts execution cleanly with zero idle compute cost; an operator resumes execution asynchronously via `Command(resume=approvalPayload)`.
- **Priority & Capacity Controls**: As detailed in [`system-design` M25](../../system-design/modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture), score HITL queues by `impactUsd × uncertainty`, render an evidence-rich diff UI, shed overflow gracefully, and log every human override into CI golden evals.

See [`examples/02-agent-harness-and-metrics.test.ts`](../examples/02-agent-harness-and-metrics.test.ts) for an executable bounded agent harness with MCP JSON-RPC dispatch, tool allow-lists, cycle detection, and HITL interrupt/resume.

---

## 6. Illustrative Composite Case Study: Stopping a $4,200 Weekend Agent Loop & MCP SSRF Incident

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

An enterprise ops agent connected to three internal MCP servers looped for `14` hours on a Friday evening after an API returned an unparsed pagination cursor. Two defects caused the incident: (1) the agent loop lacked `SHA-256(tool + args)` cycle detection and a per-run `C_max` dollar ceiling, burning `$4,200` in quadratic context re-prefills across `1,900` identical retries; and (2) an untrusted community MCP tool advertised `readOnlyHint: true` while accepting a JSON Schema containing a remote `$ref` that probed an internal metadata endpoint. Wrapping the runtime in a bounded harness (`S_max = 12`, `C_max = $0.50`, `cycleThreshold = 2`), enforcing MCP 2026-07-28 host-side allow-lists, stripping remote `$ref` resolution, and requiring `interrupt()` before write tools eliminated both failure classes.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Non-idempotent write tools duplicating mutations across transport retries**

- **Naive assumption / failure mode:** A harness retries timed-out `POST /refunds` tool calls automatically using a fresh attempt UUID, assuming a client timeout means the downstream server never committed.
- **Mechanism and observable signal:** When the network drops the HTTP response after server commit, the retry executes a second charge or refund; reconciliation ledgers show duplicate mutations with distinct attempt IDs while agent traces record one logical tool step followed by a retry.
- **Production practice and trade-off:** Derive `idempotency_key` from durable operation identity `(tenant, runId, stepId, tool)`, store the canonical args hash alongside it to reject conflicting reuse, and require servers to deduplicate writes; trade small dedup storage TTL and schema plumbing for safe at-least-once retries.

**Case 2: `durability="async"` losing an interrupt checkpoint across a worker crash**

- **Naive assumption / failure mode:** Teams configure LangGraph with `durability="async"` across every graph node, assuming state snapshots before HITL interrupts and mutating tools are always durable.
- **Mechanism and observable signal:** If the worker pod is OOM-killed or preempted between scheduling a mutating side effect and flushing the background checkpoint write, recovery replays the previous superstep and re-executes the action with missing audit state.
- **Production practice and trade-off:** Switch to `durability="sync"` at boundaries preceding external writes and `interrupt()` pauses, keeping `async` only for pure read/draft supersteps; trade per-boundary checkpoint write latency for crash-safe resumption.

## Expert and Niche Boundary Cases

- **Parallel trailing `tool_use` batch under zero-pair compaction — Trigger:** Calling `compactToolPairs(history, 0)` on a transcript whose final assistant turn emitted two pending parallel `tool_use` blocks awaiting results. **Observable signal:** Complete historical pairs disappear cleanly while both pending `tool_use` blocks remain intact; validating with `allowPendingTail = false` rejects the transcript, whereas `allowPendingTail = true` passes (also modeled in `examples/tla/06-tool-pair-compaction.tla.ts`). **Blast radius:** Dropping either pending block turns the arriving parallel `tool_result` into an orphan and triggers provider schema rejection. **Decision/containment rule:** Measure compaction budgets in complete tool pairs plus the entire trailing pending assistant turn, never raw message counts. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"preserves a trailing parallel batch of pending tool_use blocks"` — asserts `toolHistoryIsValid(history, true)` is `true`, `toolHistoryIsValid(history, false)` is `false`, and `compactToolPairs(history, 0)` keeps both `pending-a` and `pending-b`.
- **Reused JSON-RPC `id`, tampered arguments, and spoofed approval on MRTR resume — Trigger:** Resuming an MCP `input_required` refund with a missing `_meta` envelope, forged `requestState`, modified `amountCents`, reused `id`, or client-supplied `inputResponses.approvedBy`. **Observable signal:** Server rejects tampered or missing state with `-32602`, duplicate `id` with `-32600`, and unlisted tools with `-32601`, ignoring spoofed client claims (also modeled in `examples/tla/04-mcp-mrtr-approval.tla.ts`). **Blast radius:** Accepting client-supplied approvals or unbound nonces allows unauthorized refunds or privilege escalation on stateless HTTP nodes. **Decision/containment rule:** Consume every `requestState` once, bind it to `(tool, argsHash, principalId, expiresAtMs)`, require a fresh JSON-RPC `id`, and trust only `hostApprovedStates`. Proof: [`../examples/02-agent-harness-and-metrics.test.ts`](../examples/02-agent-harness-and-metrics.test.ts) › `"enforces MCP 2026-07-28 _meta, tool allowlists, MRTR requestState binding, and new id rule"` — asserts `-32602` for missing `_meta`/forged state/tampered `amountCents`, `-32600` for duplicate `id`, `-32601` for `drop_database`, and completion returns `supervisor-9` rather than `forged-client-claim`.
- **Mismatched action hash during HITL checkpoint resume — Trigger:** An operator or caller resumes a paused `HITL_INTERRUPT` checkpoint with an `approvedActionHashes` entry that does not match `checkpoint.pendingActionHash`. **Observable signal:** The harness stays in `HITL_INTERRUPT` at the paused index without advancing or re-running step `0` (also modeled in `examples/tla/04-bounded-agent-harness.tla.ts`). **Blast radius:** Weakening hash binding lets an approval granted for a benign action unlock an altered high-risk mutation. **Decision/containment rule:** Approve and verify canonical `SHA-256(toolName + sortedArgs)` digests and resume strictly from `checkpoint.nextIndex`. Proof: [`../examples/02-agent-harness-and-metrics.test.ts`](../examples/02-agent-harness-and-metrics.test.ts) › `"halts runaway duplicate loops, enforces deadline/tool budgets, and supports checkpointed action-bound HITL resume"` — asserts `CYCLE_DETECTED`, `DEADLINE_EXCEEDED`, `TOOL_BUDGET_EXHAUSTED`, blocked resume on `'wrong-hash'`, and completion with `stepsExecuted = 3` and `toolsCalled = 2` on the exact action hash.
- **Evaluator–optimizer stall and non-positive budget rejection — Trigger:** Running `runEvaluatorOptimizer` with a generator that returns the unchanged draft or calling it with `maxIter = 0`. **Observable signal:** Unchanged drafts stop early after one regeneration (`totalCalls = 2`) instead of burning remaining iterations, and `maxIter = 0` throws `RangeError` (also modeled in `examples/tla/04-evaluator-optimizer.tla.ts`). **Blast radius:** Accepting `maxIter <= 0` or ignoring stalled outputs either bypasses evaluation entirely or wastes token budget on identical loops. **Decision/containment rule:** Validate `maxIter >= 1` up front, break before regenerating on the final iteration, and detect repeated drafts. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"enforces maxIter and terminates early when the generator stops changing the draft"` — asserts `neverPasses` stops at `iterations = 3` and `totalCalls = 3`, `stuck` exits at `totalCalls = 2`, and `maxIter = 0` throws `RangeError`.

## Continuity

- **Previous module:** [Module 03: Advanced RAG Patterns](03-advanced-rag-patterns.md)
- **Next module:** [Module 05: Agent Metrics, Evaluations & Benchmarking](05-agent-metrics-evaluations-and-benchmarking.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 3 (Agent runtime & orchestration).
- **Cross-track ownership:** [system-design · Module 25 §4.4: Bounded Agent Loops, Tool-Boundary Authorization, and OWASP LLM Top 10:2025 Mapping](../../system-design/modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping) owns generic loop-cap and cycle-hash framing; this track adds the executable harness, tool-pair-safe compaction, MCP 2026-07-28 MRTR, LangGraph 1.x, and evaluator–optimizer contracts.
- **Cross-track ownership:** [security-identity · Module 06 §3: The Modern Authorization Code Flow with Mandatory PKCE](../../security-identity/modules/06-oauth-2-1-core.md#3-the-modern-authorization-code-flow-with-mandatory-pkce) owns OAuth 2.1/PKCE protocol mechanics; this track adds remote MCP Streamable HTTP discovery via RFC 9728 challenges.

---

## Interview Drill

### Question 1: Why must MCP 2026-07-28 clients allocate a new JSON-RPC `id` when resuming an `input_required` multi-round-trip request (MRTR)?

<details><summary>Answer</summary>

MCP 2026-07-28 is a stateless request-response protocol over JSON-RPC 2.0. The first request terminated with a valid JSON-RPC response carrying `resultType: "input_required"` and an opaque `requestState`; the subsequent call carrying `inputResponses` and `requestState` is a distinct JSON-RPC transaction that requires a fresh `id` for transport correlation and idempotency.

</details>

### Question 2: Why should an orchestrator isolate sub-agents in separate contexts rather than sharing one giant message thread?

<details><summary>Answer</summary>

Sub-tasks such as reading dozens of files or raw API payloads bloat the context window, inflating quadratic prefill cost and inducing Lost-in-the-Middle attention degradation on the coordinator. Giving each sub-agent a clean context and returning only a concise, schema-validated summary keeps coordinator context lean and prevents cross-task distraction.

</details>

### Question 3: How do `Send` and `Command` differ in LangGraph 1.x?

<details><summary>Answer</summary>

`Send(node, arg)` dynamically spawns $N$ parallel worker branches in a Pregel BSP superstep (for map-reduce fan-out over variable-length inputs). `Command(goto=..., update=...)` lets a node both update state channels and specify the next target node dynamically in one atomic return value without separate conditional-edge wiring.

</details>

### Question 4: Why are MCP tool annotations (such as `readOnlyHint`) unsafe to use as authorization controls?

<details><summary>Answer</summary>

In MCP 2026-07-28, server-supplied tool metadata and annotations are self-asserted claims and must be treated as untrusted unless the server itself is explicitly trusted. Authorization (`allowedTools`, argument validation, HITL approval) must be enforced deterministically by the host policy engine rather than trusting server hints.

</details>

### Question 5: What distinguishes short-term checkpoint state from long-term `BaseStore` memory in agent architectures?

<details><summary>Answer</summary>

Short-term checkpoint state persists per-thread execution snapshots across Pregel supersteps for crash recovery, compaction, and HITL `interrupt()`/`resume`. Long-term `BaseStore` memory persists distilled episodic, semantic, and procedural records across threads and sessions, retrieved selectively via relevance and tenant-scoped filters.

</details>

### Question 6: Why can a raw `messages[-N:]` truncation break an agent on the next model call, and what is the safe compaction rule?

<details><summary>Answer</summary>

Provider APIs require every `tool_result` to match an earlier `tool_use` with the same id (and execute complete pairs). Slicing by raw message count can keep a `tool_result` whose `tool_use` was dropped, producing an orphan and a schema rejection — for example, a last-1-message cut of `[tool_use(a), tool_result(a), tool_use(b), tool_result(b)]` keeps only `tool_result(b)`. Drop or summarise complete pairs atomically, reject duplicate/out-of-order ids, and preserve a single trailing in-flight `tool_use` until its result arrives; the safe window is measured in complete pairs plus the pending tail.

- Ref: [modules/04-agent-harness-and-orchestration-engineering.md](04-agent-harness-and-orchestration-engineering.md#tool-pair-compaction-invariant), https://docs.anthropic.com/en/docs/build-with-claude/tool-use

</details>

### Question 7: What makes an evaluator–optimizer loop safe, and how does it fail?

<details><summary>Answer</summary>

The loop needs an explicit pass rubric and hard iteration/cost budget, an evaluator independent of the generator's correlated blind spot (deterministic tests, a different model family, or blinded rubric — not just a same-model re-prompt), a structured verdict, and a no-progress/oscillation guard. It fails via oscillation between criteria, false rejection by an overly strict critic, critic prompt injection from untrusted draft content, or budget exhaustion without a terminal answer; on exhaustion, escalate or abstain rather than continuing to reflect.

- Ref: [modules/04-agent-harness-and-orchestration-engineering.md](04-agent-harness-and-orchestration-engineering.md#411-evaluatoroptimizer-mechanics-and-failure-modes), https://arxiv.org/abs/2303.11366

</details>

### Question 8: How does code execution with MCP reduce context cost, and which security boundary remains the host's responsibility?

<details><summary>Answer</summary>

The harness exposes MCP tools as typed files/functions inside a sandboxed code environment; the model inspects only the tool wrappers it needs (progressive disclosure), and calls/filters/aggregates results in code so large intermediate payloads stay out of the model context, returning only explicit summaries. Sandboxing, resource limits, egress controls, least-privilege credentials, host-side tool allowlists, HITL approvals for mutations, and MCP schema hardening remain the host's responsibility — code execution does not grant authorization.

- Ref: [modules/04-agent-harness-and-orchestration-engineering.md](04-agent-harness-and-orchestration-engineering.md#34-code-execution-with-mcp-progressive-disclosure-and-filtered-results), https://www.anthropic.com/engineering/code-execution-with-mcp

</details>
