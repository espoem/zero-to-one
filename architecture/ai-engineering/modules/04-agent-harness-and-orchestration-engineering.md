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

#### Planning Strategies: ReAct, Plan-Then-Execute, and Replanning

The loop above does not say when the plan is made. Three strategies are common, and they differ in cost, in recovery, and in what untrusted tool output can change:

| Strategy | When the next action is chosen | Model calls for $n$ tool steps | Recovery from a wrong assumption | What injected tool output can change |
| :-- | :-- | :-- | :-- | :-- |
| **ReAct** (Yao et al., `arXiv:2210.03629`) | After every observation | About $n + 1$, each with a longer transcript | Good: the next thought sees the failed result | The choice of the next tool, its arguments, and the answer |
| **Plan-then-execute** (Beurer-Kellner et al., `arXiv:2506.08837`) | Once, before any untrusted data is read | `1` for the plan, plus calls inside steps that need a model | None: a fixed plan continues or stops | Arguments and content of planned calls, but not which tools run |
| **Replan on failure** | Once, then again when a step fails its check | `1` plus one per replan, plus calls inside steps that need a model | Good at the failed step, with completed steps kept | The same as ReAct at each replan that reads tool output |

- **When ReAct fails:** it can repeat the same thought and action without progress. In the paper's HotpotQA failure analysis, reasoning errors, which include this repetition, are 47% of the sampled ReAct failures. The cycle hash and the step cap in `RUN_BOUNDED_AGENT_LOOP` are the control.
- **When a fixed plan fails:** the choice of a later call depends on an earlier result, for example "open the ticket that the search returns, then act on its type". Such a task needs a branch in the plan or a replan.
- **What the security claim covers:** a fixed plan protects control flow only. For the request "send today's schedule to my boss", an injection in a calendar entry cannot add a new tool call, but it can change the text of the mail. It also does not protect against an injection in the user prompt.
- **Rule for replanning:** a replan that reads tool output gives that output influence over the plan again. Limit the number of replans, validate every new step against the original tool allow-list, and ask for approval again when a new step writes. An approval is bound to one action hash, so it does not carry over to a changed step.

**Plan-and-Solve** (Wang et al., `arXiv:2305.04091`) is related but different. It is a prompt that asks the model to write a plan and then solve a reasoning problem within its own text. It executes no tools and gives no control-flow protection.

Choose plan-then-execute when the steps are known and the data is untrusted, ReAct when each step depends on the last result, and replanning when most runs follow the plan but some steps fail.

---

## 2. Tool Design & Memory Architecture

### 2.1 Tool Contract Design

Poorly designed tools cause more agent failures than weak models. Enforce four engineering rules:

- **Explicit Units & Flat Schemas**: Name fields `timeout_ms`, `refund_cents`, and `start_iso8601` instead of ambiguous `timeout` or `amount`; keep schemas flat with `additionalProperties: false`.
- **Idempotency & Safe Retries**: Mutating tools must accept an `idempotency_key` so transient network retries never double-charge or duplicate tickets.
- **Model-Recoverable Error Surfaces**: Return structured hints (`{ isError: true, code: "NOT_FOUND", hint: "Verify order_id format ORD-XXXX" }`) rather than opaque HTTP 500 strings or stack traces.
- **Read/Write Separation**: Split read-only lookup tools from mutating tools so authorization and HITL gates wrap writes cleanly.

#### Parallel and Slow Tool Calls

One assistant turn can contain several `tool_use` blocks. The provider does not run them, so the harness chooses the execution order. The rules below follow the [Claude tool-use documentation](https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use); check the pairing rules of any other provider.

1. **Order of execution:** run independent reads concurrently. Run calls one after another when they write, share state, or depend on each other. Two parallel writes to one record are a race even when each call has its own `idempotency_key`, because the key removes duplicates and does not order different writes.
2. **Pairing:** return exactly one `tool_result` for each `tool_use`, all in the next user message, and put them before any text. The `tool_use_id` makes the match, so completion order does not matter. Separate user messages for each result teach the model to stop making parallel calls.
3. **Partial failure:** when an early call in a sequential batch fails, still answer the calls that did not run, with `is_error: true` and a reason such as `Not executed: the preceding call failed`. A missing result makes the next request invalid.

```ts
// Calls in one turn: write_file (a), run_tests (b). The write fails, so the tests do not run.
[
  { type: 'tool_result', tool_use_id: 'a', is_error: true, content: 'EACCES: read-only path' },
  {
    type: 'tool_result',
    tool_use_id: 'b',
    is_error: true,
    content: 'Not executed: a preceding call failed.',
  },
];
```

**Slow tools** need a handle instead of a blocked call. Two mechanisms exist at different layers:

- **MCP Tasks** is an extension between client and server. The client declares `io.modelcontextprotocol/tasks` in its request capabilities. The server may then answer with `resultType: "task"`, a `taskId`, a TTL and a poll interval. The client stores the `taskId`, calls `tasks/get` until the status is `completed`, `failed` or `cancelled`, and answers `input_required` with `tasks/update`.
- **Claude async tools** work between the application and the model. The first `tool_result` has `status: "running"`, the model continues with other work, and the final result arrives in a later `tool_result` with the same id.

Three failures are specific to slow tools. First, `tasks/cancel` is cooperative, so a cancelled task may still complete. Treat its write as unknown, also after the status `cancelled`, until you have read the state back. Second, while a call is open, text in another tool's output can look like its result. A risky step must therefore check the approval in the application's own records, not in the conversation. Third, the compaction invariant in §2.2 describes ordinary calls with one result. An async call stays open after its `running` result, so keep the call and all its results until the final one arrives.

[`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) proves the pairing rule for results that finish out of order and for a batch that stops at the first failure.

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

### 2.3 Agent Skills: Instructions Loaded on Demand

An **agent skill** is a directory with a `SKILL.md` file: YAML frontmatter, then Markdown instructions. It can also hold scripts, reference documents and templates. The format is an open specification at [agentskills.io](https://agentskills.io/specification). It is one concrete form of the procedural tier in §2.2. Two other uses of the word differ: the reusable functions in §3.4 are code that the agent saved, and the skills in an A2A Agent Card describe what a remote agent offers.

```markdown
---
name: refund-review
description: Checks a refund request against policy and drafts the decision. Use when a ticket asks for money back.
---

1. Run `scripts/fetch_order.py <order_id>` and read its output.
2. If the order is older than the return window, read `references/exceptions.md`.
3. Draft the decision. Do not call the refund tool. A person approves it.
```

A skill saves context because its parts load at three different times:

| Level | Content | When it enters the context | Size guidance in the specification |
| :-: | :-- | :-- | :-- |
| 1 | `name` and `description` of every installed skill | At startup, always | About 100 tokens per skill |
| 2 | The body of `SKILL.md` | When the skill is activated | Under 5,000 tokens recommended, under 500 lines |
| 3 | Files in `scripts/`, `references/`, `assets/` | When a step needs them; for a script that the agent runs, only its output | No fixed limit |

- **Skill, tool, or system prompt:** a tool gives the agent an action, and a skill explains how to do a task with the actions it already has. A rule that applies to every request belongs in the system prompt, because a skill that is not activated has no effect.
- **When it fails to load:** the model chooses from the description alone. "Helps with refunds" matches poorly. State what the skill does and when to use it, and test this with requests that should activate the skill and similar requests that should not.
- **When it loads too much:** a long body stays in the context after activation. Move rare branches to reference files and link them directly from `SKILL.md`.
- **Permissions:** the optional `allowed-tools` field lists tools that are approved in advance. It is experimental, support varies between agents, and it comes from the author of the skill. The host allow-list and the approval gates in §5 still decide.
- **Supply chain:** a skill is instructions plus code that run with the access of the agent. The [Claude documentation](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview#security-considerations) advises using only trusted sources and treating a skill like installed software. Review every file, pin a version, and review again after each change. A skill that fetches instructions from a URL can change after the review. See [Module 07 Layer 4](07-ai-security-stack-and-responsible-ai.md#layer-4-model-scanning--supply-chain-serialization).

MCP servers can also publish skills through the `io.modelcontextprotocol/skills` extension. An entry carries a manifest with the size and SHA-256 digest of each file. The host must verify each file before use and must ask for approval again when the manifest changes. The digest proves that the file matches the manifest of the server; it does not prove that the content is safe.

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
3. **Multi-Round-Trip Requests (MRTR)**: Results carry `resultType`: `"complete"` (default if omitted) or `"input_required"`; the Tasks extension adds `"task"`. Returning `"input_required"` with `requestState` drives MRTR (pairing with `elicitation/create` in form or URL mode); the client's retry sends `inputResponses` + `requestState` and **must** allocate a fresh JSON-RPC `id`.
4. **2026-07-28 Spec Deltas & Security Rules**:
   - **Deprecated**: `sampling`, `roots`, and `logging` capabilities are deprecated in favor of host-controlled flows.
   - **New**: `server/discover`, unified `subscriptions/listen` (replaces `resources/subscribe`), response caching (`ttlMs`, `cacheScope`), and extensions (`Tasks`, `Skills`, `MCP Apps`).
   - **Deterministic Caching**: `tools/list` should return tools in the same order while the tool set is unchanged, so clients can cache the list and prompt prefix caches stay intact.
   - **Schema & Handle Security**: JSON Schema defaults to **2020-12**; servers must **never** auto-dereference remote `$ref` URIs (SSRF/DoS) and must bound `anyOf`/`$defs` recursion depth. Because MCP is per-request stateless, stateful operations must issue **explicit opaque handles** whose authorization is re-validated on every call with a bounded TTL. Tool annotations (`readOnlyHint`, `destructiveHint`) are **untrusted** unless the server itself is trusted.

#### Structured Tool Results and `outputSchema`

A tool result can carry two forms of the same answer. `content` is a list of items for the model: `text`, `image`, `audio`, `resource_link` or an embedded `resource`. `structuredContent` is one JSON value for code, and it can be an object, an array, a string, a number, a boolean or `null`. A tool may declare `outputSchema`, a JSON Schema for that value:

```json
{
  "resultType": "complete",
  "content": [{ "type": "text", "text": "{\"order_id\":\"ORD-1\",\"total_cents\":1999}" }],
  "structuredContent": { "order_id": "ORD-1", "total_cents": 1999 }
}
```

- **Duties:** with an `outputSchema`, the server MUST return conforming structured results, and the client SHOULD validate them. For older clients, the server SHOULD also put the serialized JSON in a `text` item.
- **Order of checks in the client:** read `resultType` first, because an `input_required` result or a task handle has no final output. Then read `isError`. Validate `structuredContent` only for a completed call without an error.
- **Two error channels:** an unknown tool or a malformed request is a JSON-RPC protocol error. A failed API call, a value out of range or a business rule is a normal result with `isError: true`, and the client SHOULD show it to the model so that it can correct the call.
- **What a valid result does not prove:** the schema checks shape, not truth or safety. A string field can still contain an injected instruction, so a valid result remains untrusted data. This field is also unrelated to the structured outputs of [Module 01 §4.2](01-llm-fundamentals-prompt-and-context-engineering.md#42-structured-outputs-cfgfsm-vs-runtime-validation-zod--pydantic), which constrain what a model generates.

**Failure to plan for:** validation happens after the call. If a refund tool returns a result with a missing field, the client rejects the result, but the refund may already exist. Read the state back or retry with the same `idempotency_key`; do not treat the validation error as "nothing happened". The test `test_client_rejects_result_that_breaks_output_schema_after_the_tool_ran` in [`examples/python/test_mcp_python_realisations.py`](../examples/python/test_mcp_python_realisations.py) shows this with SDK `2.4.0`: the client raises an error, and the side effect has been recorded.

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

#### 4.1.2 Delegation Briefs and the Single-Agent Baseline

A worker with its own context sees only what the orchestrator sends. The brief is therefore the whole interface. [Anthropic's report on its multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) names four parts: an objective, an output format, guidance on tools and sources, and clear task boundaries. This track adds the reason for the task, so that the worker can judge unclear cases, and a stop rule:

```yaml
objective: List the breaking changes between SDK 3.x and 4.0 that affect our retry wrapper.
reason: We decide this week whether the upgrade fits into one release.
sources: Official changelog and migration guide only.
tools: [fetch_page, read_file, write_artifact]
boundaries: Do not review the auth module. Another worker owns it. Write only to artifacts/.
output: A table with change, affected file, required action, source URL. Write it to artifacts/sdk-4.md and return the path.
stop: At most 12 tool calls. If the changelog does not answer a point, return it as "unknown".
```

- **Vague brief:** the same report describes workers that got short instructions such as "research the semiconductor shortage". They duplicated each other's searches and left gaps. Give each worker a part of the question that no other worker has.
- **Lossy hand-off:** a summary of a summary loses facts. Let the worker store the full result as an artifact and return a reference with a short summary.
- **Too many workers:** early versions of that system started 50 subagents for simple queries. Put the number of workers and calls for each task size into the orchestrator prompt, and enforce the maximum in host code.

**Measure one agent first.** In Anthropic's data, agents used about 4 times the tokens of a chat, and multi-agent systems about 15 times. Their multi-agent system beat a single agent by 90.2% on an internal research evaluation, which consisted of broad questions that split into independent parts. The same report says that tasks where all agents need the same context, or where the parts depend on each other, are a poor fit. The result therefore does not transfer to your task without a test:

1. Run one agent with good tools on the evaluation suite. Record success, cost per task, and latency.
2. Give the single agent the same token budget as the multi-agent version. Otherwise the comparison measures the extra tokens and not the architecture.
3. Keep the multi-agent version only if it wins on success by more than the noise of the suite ([Module 05 §4.2](05-agent-metrics-evaluations-and-benchmarking.md#42-eval-detection-sensitivity-confidence-intervals-and-statistical-power)) and the extra cost per solved task is acceptable.

#### 4.1.3 An Agent Team as Files

A coding agent can keep its team in the repository, so that a change to a role goes through a review like code. This is the layout of Claude Code ([subagents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks-guide), checked on 2026-12-26); other agents use other paths for the same parts:

| Part | File | Strength |
| :-- | :-- | :-- |
| Rules for everybody | `CLAUDE.md` | Advice: the model can ignore it |
| A role | `.claude/agents/<name>.md` with `name`, `description` and its own system prompt; `tools` and `model` are optional | `tools` is a limit, and without it the role inherits the tools of the main conversation; the text is advice |
| A procedure | `.claude/skills/<name>/SKILL.md` ([§2.3](#23-agent-skills-instructions-loaded-on-demand)) | Advice, loaded when needed |
| A check | A hook in `.claude/settings.json`, for example on `PreToolUse` | Enforced: code runs before the tool, and exit code 2 blocks it |
| Notes of a role | `.claude/agent-memory/<name>/`, if the role sets `memory: project` | Data from earlier runs; review it like other text from a model |

```markdown
---
name: reviewer
description: Reviews a finished change for bugs and missing tests. Use after every code change.
tools: Read, Glob, Grep
---

Report each problem with file, line and a failing case. Do not suggest style changes.
```

- **Tools make the role.** A reviewer that has only the reading tools in its list cannot repair what it should judge. Leaving out `Edit` and `Write` is not enough: with `Bash` or an MCP tool that writes, it can still change files.
- **The router needs no agent of its own.** The main conversation chooses a role from its `description`, as with a skill. A vague description sends work to the wrong role.
- **Rules that must hold belong in a hook** or in the permissions, not in a prompt.
- **Start with one role.** A reviewer with a fresh context is a useful first one, because it does not share the assumptions of the author. Add a planner or a researcher only if the comparison in §4.1.2 shows a gain.

#### 4.1.4 Project Context Files

A coding agent can read how the code behaves. It often cannot tell what the code should do, or why. Write those facts down: requirements with acceptance criteria, architecture and dependency rules, design tokens, database and API contracts, and the rules for testing, security and deployment.

| File (example name) | Answers | Source of truth, or when to skip it |
| :-- | :-- | :-- |
| `PRODUCT-REQUIREMENTS.md` | Who are the users, what do they need, when is a feature done? | Keep acceptance criteria here unless a tracker that the agent can read already holds them |
| `ARCHITECTURE.md` | Which stack, request flow, folders and dependency rules? | A lint or build rule that enforces a dependency is the authority |
| `AGENTS.md` or `CLAUDE.md` | How to build and test, which conventions to follow, where the other files are | Hand-written; keep it short |
| `DESIGN-SYSTEM.md` | Which tokens, components and states? | Token and component source files; skip without a user interface |
| `DATABASE-SCHEMA.md` | Which tables, relations and constraints? | Migrations or the schema itself; write only what they cannot say |
| `API-DOCUMENTATION.md` | Which endpoints, inputs, outputs and errors? | An OpenAPI document or typed schema |
| `TESTING.md` | What must be tested, and with which commands? | Test configuration and CI; skip if a few lines in the instruction file are enough |
| `SECURITY-MODEL.md` | Which data is sensitive, who may do what? | Code and policy enforce it; the file states the intent. Keep `SECURITY.md` for the [security policy](https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository) that tells how to report a vulnerability |
| `DEPLOYMENT.md` | How does a change reach production and roll back? | Pipeline definitions; skip until something is deployed |

Start with three: requirements, architecture and agent instructions. Add another file when the agent or a reviewer repeatedly misses what it would say. Prefer a generated or executable source to a hand-written copy, because a copy goes stale.

**`AGENTS.md` and `CLAUDE.md`.** [`AGENTS.md`](https://agents.md) is an open format in plain Markdown, with no required fields, that many coding agents read. In a monorepo a subproject can have its own file; the nearest one to the edited file takes precedence, and an explicit chat prompt overrides it. Claude Code handles its files differently ([memory documentation](https://code.claude.com/docs/en/memory), checked on 2026-12-30):

- It loads `CLAUDE.md` files from the working directory and the directories above it at launch, and concatenates them. A file in a subdirectory loads when Claude works with files there.
- From version 2.1.277 it can read `AGENTS.md`. By default it does so only if no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` is in the working directory or above it.
- To share one file when you also have a `CLAUDE.md`, put `@AGENTS.md` in it and add the Claude-specific lines below.
- An `@path` import is relative to the file that contains it, with at most four hops. Imported files load together with that file, so imports organize text but do not save context. The documentation advises under 200 lines per `CLAUDE.md`.

**What stays out.** These are recommendations of this track:

- Secrets and real credentials ([Module 07 Layer 5](07-ai-security-stack-and-responsible-ai.md#layer-5-secrets-hygiene--cyclonedx-17-ml-bom)).
- Long text in the instruction file, because every session pays for it. Link to the file, or make a procedure a skill ([§2.3](#23-agent-skills-instructions-loaded-on-demand)).
- Rules that a linter or a hook can enforce: Claude Code treats `CLAUDE.md` as context, not as enforced configuration ([§4.1.3](#413-an-agent-team-as-files)).

**Keep them current.** Change the file in the same commit as the behavior it describes. Let the file and CI call the same script, for example one entry in `package.json`; a wrong command then fails the build and not only the reader.

### 4.2 LangGraph 1.x Runtime Mechanics

**LangGraph** (`1.2.24` Python / `1.7.5` `@langchain/langgraph`) models stateful workflows as directed cyclic graphs executed via **Pregel / Bulk Synchronous Parallel (BSP) supersteps**:

- **`StateGraph(State)`**: Nodes read shared typed state channels and return partial updates merged via **reducers** (e.g., appending messages or reducing counts deterministically across parallel branches).
- **Dynamic Control (`Send` & `Command`)**: `Send(node, payload)` fans out dynamic parallel map-reduce branches (ideal for GraphRAG or per-file sub-tasks), while `Command(goto=..., update=...)` unifies state mutation and conditional routing inside a single node return.
- **Durable Execution**: Compiling with a checkpointer (`langgraph-checkpoint>=4.3.0`, configuring `durability="exit"|"async"|"sync"`) snapshots state at superstep boundaries for crash recovery, time-travel replay, and cross-thread `BaseStore` persistence.
- **Subgraphs**: a compiled graph can be a node of another graph. It sees only the state keys that both schemas share, so a private draft of a worker does not reach the parent. With different keys, call the subgraph inside a node function and map the state yourself. By default it inherits the checkpointer, and the parent stores one checkpoint for the whole subgraph: time travel cannot start between two of its nodes. Compile it with `checkpointer=True` if you need that.
- **Retry per node**: `add_node("fetch", fetch, retry_policy=RetryPolicy(max_attempts=3))` repeats one node instead of the whole run. The count includes the first attempt. A repeated node runs from its beginning, so its writes need an `idempotency_key`.
- **Streaming**: `stream_mode="values"` sends the full state after each step, `"updates"` only the change of each node, `"messages"` the tokens of the model, and `"custom"` your own progress data. Steps inside a subgraph appear only with `subgraphs=True`; without it, a long worker looks frozen.

**Do not rely on the default retry rule.** We ran `default_retry_on` of version `1.2.24` with common network errors:

| Error           | `requests`       | `httpx`      |
| :-------------- | :--------------- | :----------- |
| HTTP 404 or 429 | Repeated         | Not repeated |
| HTTP 503        | Repeated         | Repeated     |
| Timeout         | **Not repeated** | Repeated     |

The built-in `TimeoutError` and `requests.ConnectionError` are not repeated either: the rule excludes `OSError` and its subclasses, except the built-in `ConnectionError` family. The 404 of `requests` is repeated because the rule tests the response object itself, which is false for every error status. Pass your own `retry_on` that names the temporary errors, and handle a 429 inside the node: `RetryPolicy` waits by its own interval and does not read `Retry-After`.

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
