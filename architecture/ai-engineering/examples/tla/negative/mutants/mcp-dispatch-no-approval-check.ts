// Seeded-bug copy of dispatchMcpRequestWith (lib/02-agent-harness-core.ts) that skips the host-approval check.
import type {
  HarnessIdentitySources,
  McpSessionContext,
  McpToolRequest,
  McpToolResponse,
} from '../../../lib/02-agent-harness-core.ts';

export function dispatchMcpRequestWith(
  req: McpToolRequest,
  ctx: McpSessionContext,
  ids: HarnessIdentitySources,
): McpToolResponse {
  // Stateless MCP 2026-07-28 required _meta validation
  if (!req._meta?.['io.modelcontextprotocol/protocolVersion'] || !req._meta?.clientCapabilities) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: {
        code: -32602,
        message: 'Missing required _meta protocolVersion or clientCapabilities',
      },
    };
  }

  if (ctx.seenIds.has(req.id)) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: {
        code: -32600,
        message: 'Duplicate JSON-RPC id: MRTR retries must allocate a new id',
      },
    };
  }
  ctx.seenIds.add(req.id);

  if (!ctx.allowedTools.has(req.params.name)) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: `Forbidden tool invocation: ${req.params.name}` },
    };
  }

  if (req.params.name === 'issue_refund') {
    const argsHash = ids.hashAction(req.params.name, req.params.arguments);
    const now = ctx.nowMs ?? 1_000_000;
    const stateToken = req.params.requestState;

    // Never trust client-supplied inputResponses.approvedBy without a matching host-verified requestState
    if (!stateToken) {
      const nonce = `state_${ids.newNonce()}`;
      ctx.pendingStates.set(nonce, {
        tool: req.params.name,
        argsHash,
        principalId: ctx.principalId,
        expiresAtMs: now + 300_000,
      });
      return {
        jsonrpc: '2.0',
        id: req.id,
        result: {
          resultType: 'input_required',
          requestState: nonce,
          structuredContent: { prompt: 'HITL supervisor approval required for refund' },
        },
      };
    }

    const pending = ctx.pendingStates.get(stateToken);
    ctx.pendingStates.delete(stateToken); // Single-use token
    const verifiedApprover = ctx.hostApprovedStates.get(stateToken);
    ctx.hostApprovedStates.delete(stateToken);

    if (
      !pending ||
      now > pending.expiresAtMs ||
      pending.tool !== req.params.name ||
      pending.argsHash !== argsHash ||
      pending.principalId !== ctx.principalId ||
      false
    ) {
      return {
        jsonrpc: '2.0',
        id: req.id,
        error: {
          code: -32602,
          message: 'Invalid, expired, replayed, or argument-mismatched MRTR requestState',
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id: req.id,
      result: {
        resultType: 'complete',
        structuredContent: {
          status: 'executed',
          tool: req.params.name,
          approvedBy: verifiedApprover,
        },
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id: req.id,
    result: {
      resultType: 'complete',
      structuredContent: { status: 'executed', tool: req.params.name },
    },
  };
}
