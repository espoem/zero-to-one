import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// ============================================================================
// 1. LoRA / QLoRA Parameter & VRAM Estimator (Hu et al. 2021; Dettmers et al. 2023)
// ============================================================================

interface LoraMemoryEstimate {
  readonly fullParamsPerMatrix: number;
  readonly loraParamsPerMatrix: number;
  readonly trainableRatio: number;
  readonly fullFtVramGb: number;
  readonly loraVramGb: number;
  readonly qloraVramGb: number;
}

function estimateLoraAndVram(params: {
  readonly totalModelParamsB: number;
  readonly hiddenDim: number;
  readonly adaptedMatricesCount: number;
  readonly rank: number;
}): LoraMemoryEstimate {
  const { totalModelParamsB, hiddenDim, adaptedMatricesCount, rank } = params;
  if (rank <= 0 || rank >= hiddenDim) {
    throw new Error('LoRA rank r must satisfy 0 < r < hiddenDim');
  }

  const fullParamsPerMatrix = hiddenDim * hiddenDim;
  const loraParamsPerMatrix = 2 * rank * hiddenDim;
  const totalParams = totalModelParamsB * 1e9;
  const totalTrainableLora = loraParamsPerMatrix * adaptedMatricesCount;
  const trainableRatio = totalTrainableLora / totalParams;

  const bytesToGb = (bytes: number): number => bytes / 1e9;
  // Mixed-precision AdamW: BF16 weights (2B) + BF16 grads (2B) + FP32 master/m/v (12B) = 16 B/param
  const fullFtVramGb = bytesToGb(totalParams * 16);
  // LoRA: frozen BF16 base (2B/param) + trainable adapter states (16B/trainable param)
  const loraVramGb = bytesToGb(totalParams * 2 + totalTrainableLora * 16);
  // QLoRA: frozen NF4 + double-quant constants (~0.55B/param) + trainable adapter states (16B/trainable param)
  const qloraVramGb = bytesToGb(totalParams * 0.55 + totalTrainableLora * 16);

  return {
    fullParamsPerMatrix,
    loraParamsPerMatrix,
    trainableRatio,
    fullFtVramGb,
    loraVramGb,
    qloraVramGb,
  };
}

// ============================================================================
// 2. Direct Preference Optimization (DPO) Loss (Rafailov et al., 2023)
// ============================================================================

function dpoLoss(params: {
  readonly policyLogProbChosen: number;
  readonly refLogProbChosen: number;
  readonly policyLogProbRejected: number;
  readonly refLogProbRejected: number;
  readonly beta: number;
}): { readonly loss: number; readonly implicitRewardMargin: number } {
  if (params.beta <= 0) {
    throw new Error('DPO beta must be strictly positive');
  }
  const chosenLogRatio = params.policyLogProbChosen - params.refLogProbChosen;
  const rejectedLogRatio = params.policyLogProbRejected - params.refLogProbRejected;
  const implicitRewardMargin = params.beta * (chosenLogRatio - rejectedLogRatio);
  // Numerically stable -log(sigmoid(z)) = log(1 + exp(-z))
  const loss =
    implicitRewardMargin >= 0
      ? Math.log1p(Math.exp(-implicitRewardMargin))
      : -implicitRewardMargin + Math.log1p(Math.exp(implicitRewardMargin));
  return { loss, implicitRewardMargin };
}

// ============================================================================
// 3. A2A Agent Card & MCP RFC 9728 Protected Resource Discovery Validator
// ============================================================================

interface A2AAgentCard {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly version: string;
  readonly skills: readonly { readonly id: string; readonly name: string }[];
  readonly securitySchemes?: Readonly<Record<string, { readonly type: string }>>;
}

function validateA2AAgentCard(
  card: unknown,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (typeof card !== 'object' || card === null) {
    return { ok: false, reason: 'Agent Card must be a JSON object' };
  }
  const c = card as Partial<A2AAgentCard>;
  if (!c.name || !c.description || !c.version) {
    return { ok: false, reason: 'Missing required identity fields (name, description, version)' };
  }
  if (typeof c.url !== 'string') {
    return { ok: false, reason: 'Missing endpoint url' };
  }
  let parsed: URL;
  try {
    parsed = new URL(c.url);
  } catch {
    return { ok: false, reason: 'Invalid endpoint URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'A2A endpoint URL must use HTTPS' };
  }
  if (!Array.isArray(c.skills) || c.skills.length === 0) {
    return { ok: false, reason: 'Agent Card must declare at least one skill' };
  }
  return { ok: true };
}

function parseMcpRfc9728Challenge(
  wwwAuthenticate: string,
):
  | { readonly ok: true; readonly resourceMetadataUrl: string; readonly scope?: string }
  | { readonly ok: false; readonly reason: string } {
  if (!wwwAuthenticate.startsWith('Bearer ')) {
    return { ok: false, reason: 'Challenge must use Bearer scheme' };
  }
  const metaMatch = /resource_metadata="([^"]+)"/.exec(wwwAuthenticate);
  if (!metaMatch?.[1]) {
    return { ok: false, reason: 'Missing RFC 9728 resource_metadata parameter' };
  }
  let parsed: URL;
  try {
    parsed = new URL(metaMatch[1]);
  } catch {
    return { ok: false, reason: 'Invalid resource_metadata URL' };
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.pathname.includes('/.well-known/oauth-protected-resource')
  ) {
    return {
      ok: false,
      reason: 'resource_metadata must be HTTPS /.well-known/oauth-protected-resource',
    };
  }
  const scopeMatch = /scope="([^"]+)"/.exec(wwwAuthenticate);
  return {
    ok: true,
    resourceMetadataUrl: parsed.toString(),
    scope: scopeMatch?.[1],
  };
}

// ============================================================================
// 4. Text-to-SQL Read-Only Safety Gate
// ============================================================================

const FORBIDDEN_SQL_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|EXEC|EXECUTE|ATTACH|DETACH|PRAGMA|INTO\s+OUTFILE)\b/i;

function validateReadOnlySql(
  sql: string,
  allowedTables: ReadonlySet<string>,
  maxLimit = 500,
):
  | { readonly ok: true; readonly normalizedSql: string }
  | { readonly ok: false; readonly reason: string } {
  // Strip SQL comments before inspection to block comment-smuggled DML
  const stripped = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .trim();

  if (!stripped) {
    return { ok: false, reason: 'Empty SQL query' };
  }

  // Reject stacked statements (any semicolon except a single trailing one)
  const withoutTrailingSemi = stripped.replace(/;\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    return { ok: false, reason: 'Stacked multi-statement SQL is forbidden' };
  }

  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemi)) {
    return { ok: false, reason: 'Only SELECT / WITH read-only queries are permitted' };
  }

  if (FORBIDDEN_SQL_KEYWORDS.test(withoutTrailingSemi)) {
    return { ok: false, reason: 'Query contains forbidden write/DDL/admin SQL keyword' };
  }

  // Verify every FROM / JOIN table identifier is in the allow-list
  const tableMatches = [
    ...withoutTrailingSemi.matchAll(/\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_.]*)/gi),
  ];
  if (tableMatches.length === 0) {
    return { ok: false, reason: 'Query must reference at least one allowed table' };
  }
  for (const match of tableMatches) {
    const table = match[1]?.toLowerCase() ?? '';
    if (!allowedTables.has(table)) {
      return { ok: false, reason: `Table '${table}' is not in the read-only allow-list` };
    }
  }

  // Enforce a bounded LIMIT clause
  const limitMatch = /\bLIMIT\s+(\d+)\b/i.exec(withoutTrailingSemi);
  if (limitMatch?.[1]) {
    const requested = Number.parseInt(limitMatch[1], 10);
    if (requested > maxLimit) {
      return { ok: false, reason: `LIMIT ${requested} exceeds maximum allowed ${maxLimit}` };
    }
    return { ok: true, normalizedSql: withoutTrailingSemi };
  }

  return { ok: true, normalizedSql: `${withoutTrailingSemi} LIMIT ${maxLimit}` };
}

// ============================================================================
// 5. Model Cascading Router & Dynamic Tool Search (Deferred Loading)
// ============================================================================

interface RouteDecision {
  readonly tier: 'fast' | 'frontier';
  readonly estimatedCostUsd: number;
}

function routeWithCascade(params: {
  readonly fastConfidence: number;
  readonly threshold: number;
  readonly fastCostUsd: number;
  readonly frontierCostUsd: number;
}): RouteDecision {
  if (params.fastConfidence >= params.threshold) {
    return { tier: 'fast', estimatedCostUsd: params.fastCostUsd };
  }
  // Escalated requests pay both the fast screening call and the frontier call
  return { tier: 'frontier', estimatedCostUsd: params.fastCostUsd + params.frontierCostUsd };
}

interface ToolDef {
  readonly name: string;
  readonly description: string;
}

function dynamicToolSearch(
  query: string,
  registry: readonly ToolDef[],
  topK: number,
): readonly ToolDef[] {
  const queryTerms = new Set(query.toLowerCase().split(/\W+/).filter(Boolean));
  return [...registry]
    .map((tool) => {
      const hay = `${tool.name} ${tool.description}`.toLowerCase().split(/\W+/);
      let hits = 0;
      for (const word of hay) {
        if (queryTerms.has(word)) hits += 1;
      }
      return { tool, hits };
    })
    .sort((a, b) => b.hits - a.hits || a.tool.name.localeCompare(b.tool.name))
    .slice(0, topK)
    .map((entry) => entry.tool);
}

// ============================================================================
// Deterministic Test Suite
// ============================================================================

describe('Fine-Tuning Math, A2A/MCP Discovery, Text-to-SQL Gate & Cascading Routing', () => {
  it('proves LoRA parameter reduction and QLoRA NF4 VRAM savings vs full fine-tuning', () => {
    const est = estimateLoraAndVram({
      totalModelParamsB: 70,
      hiddenDim: 8192,
      adaptedMatricesCount: 80 * 4, // 80 layers x (Q, K, V, O)
      rank: 16,
    });

    assert.equal(est.fullParamsPerMatrix, 67_108_864);
    assert.equal(est.loraParamsPerMatrix, 262_144);
    assert.ok(est.trainableRatio < 0.002, 'LoRA trainable ratio should stay under 0.2%');
    assert.ok(est.fullFtVramGb > 1000, '70B full FT AdamW exceeds 1 TB VRAM');
    assert.ok(
      est.qloraVramGb < 45,
      '70B QLoRA base + adapters fits under 45 GB before activations',
    );
    assert.ok(est.qloraVramGb < est.loraVramGb && est.loraVramGb < est.fullFtVramGb);

    assert.throws(
      () =>
        estimateLoraAndVram({
          totalModelParamsB: 8,
          hiddenDim: 4096,
          adaptedMatricesCount: 128,
          rank: 0,
        }),
      /LoRA rank/,
    );
  });

  it('proves DPO loss strictly decreases as preferred log-ratio rises above rejected', () => {
    const inverted = dpoLoss({
      policyLogProbChosen: -12,
      refLogProbChosen: -10,
      policyLogProbRejected: -8,
      refLogProbRejected: -10,
      beta: 0.1,
    });
    const aligned = dpoLoss({
      policyLogProbChosen: -8,
      refLogProbChosen: -10,
      policyLogProbRejected: -12,
      refLogProbRejected: -10,
      beta: 0.1,
    });

    assert.ok(inverted.implicitRewardMargin < 0);
    assert.ok(aligned.implicitRewardMargin > 0);
    assert.ok(
      aligned.loss < inverted.loss,
      'Aligned policy must have lower DPO loss than inverted policy',
    );
    assert.ok(aligned.loss < Math.log(2), 'Positive margin must beat random-chance log(2) loss');
  });

  it('validates A2A Agent Cards and MCP RFC 9728 Protected Resource Metadata headers', () => {
    const validCard = validateA2AAgentCard({
      name: 'billing-specialist',
      description: 'Resolves invoice discrepancies and refund eligibility.',
      url: 'https://agents.example.com/a2a',
      version: '1.0.0',
      skills: [{ id: 'refund-check', name: 'Refund Eligibility Check' }],
      securitySchemes: { oauth2: { type: 'oauth2' } },
    });
    assert.equal(validCard.ok, true);

    const insecureCard = validateA2AAgentCard({
      name: 'spoofed-agent',
      description: 'Plain HTTP agent',
      url: 'http://agents.example.com/a2a',
      version: '1.0.0',
      skills: [{ id: 's1', name: 'S1' }],
    });
    assert.equal(insecureCard.ok, false);

    const validHeader = parseMcpRfc9728Challenge(
      'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource", scope="tools:read"',
    );
    assert.equal(validHeader.ok, true);
    if (validHeader.ok) {
      assert.equal(validHeader.scope, 'tools:read');
    }

    const badHeader = parseMcpRfc9728Challenge(
      'Bearer resource_metadata="http://evil.example.com/metadata"',
    );
    assert.equal(badHeader.ok, false);
  });

  it('enforces Text-to-SQL read-only allow-lists and blocks DML, stacked queries, and comment smuggling', () => {
    const allowed = new Set(['orders', 'customers']);

    const safe = validateReadOnlySql(
      'SELECT c.region, COUNT(*) FROM orders o JOIN customers c ON o.customer_id = c.id GROUP BY c.region',
      allowed,
      200,
    );
    assert.equal(safe.ok, true);
    if (safe.ok) {
      assert.match(safe.normalizedSql, /LIMIT 200$/);
    }

    // Negative tests: stacked query, comment-smuggled DELETE, unauthorized table, excessive LIMIT
    assert.equal(validateReadOnlySql('SELECT * FROM orders; DROP TABLE orders', allowed).ok, false);
    assert.equal(
      validateReadOnlySql('/* harmless */ DELETE FROM orders WHERE id = 1', allowed).ok,
      false,
    );
    assert.equal(validateReadOnlySql('SELECT * FROM payroll_secrets LIMIT 10', allowed).ok, false);
    assert.equal(validateReadOnlySql('SELECT * FROM orders LIMIT 50000', allowed, 500).ok, false);
  });

  it('proves model cascading reduces expected cost and dynamic tool search bounds prompt tool count', () => {
    const confidences = [0.95, 0.91, 0.88, 0.92, 0.45, 0.96, 0.89, 0.3, 0.94, 0.9];
    const fastCost = 0.001;
    const frontierCost = 0.02;

    const cascadeTotal = confidences.reduce(
      (sum, c) =>
        sum +
        routeWithCascade({
          fastConfidence: c,
          threshold: 0.85,
          fastCostUsd: fastCost,
          frontierCostUsd: frontierCost,
        }).estimatedCostUsd,
      0,
    );
    const frontierOnlyTotal = confidences.length * frontierCost;
    assert.ok(
      cascadeTotal < frontierOnlyTotal * 0.3,
      'Cascading 80% to fast model cuts spend by >70%',
    );

    const registry: ToolDef[] = Array.from({ length: 60 }, (_, idx) => ({
      name: idx === 42 ? 'stripe_refund_invoice' : `internal_tool_${idx}`,
      description:
        idx === 42
          ? 'Issue a partial or full refund for a Stripe invoice'
          : 'Generic operational helper',
    }));
    const selected = dynamicToolSearch('refund stripe invoice', registry, 5);
    assert.equal(selected.length, 5);
    assert.equal(selected[0]?.name, 'stripe_refund_invoice');
  });
});
