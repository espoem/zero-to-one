// Seeded-bug spec (expected exit 12): the mutant dispatchMcpRequestWith executes a refund without a host-verified approver, so refundRequiresBoundSingleUseApproval fails.
// Bounds: JSON-RPC ids in {r1, r2, r3} (each accepted once, so at most 3 dispatches); tool issue_refund;
// refund amount in {a, b}; requestState in {none, latest issued nonce, forged}; at most 2 host approvals;
// nonces are a deterministic counter; the clock is fixed so tokens never expire inside the model.
// Unmodeled: token expiry, transport, multiple principals, non-refund tools, SHA-256 (the args digest is
// injected as tool:amount, which is injective over the modeled domain).
// Implementation: architecture/ai-engineering/examples/lib/02-agent-harness-core.ts (dispatchMcpRequestWith).
import { dispatchMcpRequestWith } from './mutants/mcp-dispatch-no-approval-check.ts';
import type {
  HarnessIdentitySources,
  McpSessionContext,
  PendingMcpApproval,
} from '../../lib/02-agent-harness-core.ts';

let nonceCounter = 0;
const ids: HarnessIdentitySources = {
  hashAction: (toolName, args) => `${toolName}:${String(args.amount)}`,
  newNonce: () => {
    nonceCounter += 1;
    return `n${nonceCounter}`;
  },
};

let ctx: McpSessionContext = {
  principalId: 'agent-1',
  allowedTools: new Set(['issue_refund']),
  seenIds: new Set<string>(),
  pendingStates: new Map<string, PendingMcpApproval>(),
  hostApprovedStates: new Map<string, string>(),
  nowMs: 1_000_000,
};
let latestNonce = '';
let issuedFor: Record<string, string> = {};
let approved: string[] = [];
let executed: string[] = [];
let executedArgs: string[] = [];

export const call = (
  id: 'r1' | 'r2' | 'r3',
  state: 'none' | 'latest' | 'forged',
  amount: 'a' | 'b',
) => {
  if (ctx.seenIds.has(id)) return;
  const requestState = state === 'none' ? undefined : state === 'latest' ? latestNonce : 'forged';
  const response = dispatchMcpRequestWith(
    {
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: {
        name: 'issue_refund',
        arguments: { amount },
        ...(requestState === undefined ? {} : { requestState }),
      },
      _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', clientCapabilities: {} },
    },
    ctx,
    ids,
  );
  const result = response.result;
  if (result?.resultType === 'input_required' && result.requestState) {
    latestNonce = result.requestState;
    issuedFor = { ...issuedFor, [latestNonce]: amount };
  } else if (result?.resultType === 'complete' && requestState !== undefined) {
    executed = [...executed, requestState];
    executedArgs = [...executedArgs, amount];
  }
};

export const hostApprove = () => {
  if (latestNonce === '' || approved.length >= 2 || approved.includes(latestNonce)) return;
  approved = [...approved, latestNonce];
  ctx.hostApprovedStates.set(latestNonce, 'supervisor-1');
};

// Invariant: [Module 04 §3](../../../modules/04-agent-harness-and-orchestration-engineering.md#3-model-context-protocol-mcp-2026-07-28)
// §3.2 MRTR invariant: a refund executes only with a host-verified, single-use requestState whose
// bound arguments match the resumed call.
export const refundRequiresBoundSingleUseApproval = (): boolean =>
  executed.every(
    (nonce, i) =>
      approved.includes(nonce) &&
      issuedFor[nonce] === executedArgs[i] &&
      executed.indexOf(nonce) === i,
  );
