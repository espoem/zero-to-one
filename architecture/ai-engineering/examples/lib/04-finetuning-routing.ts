// ============================================================================
// 1. LoRA / QLoRA Parameter & VRAM Estimator (Hu et al. 2021; Dettmers et al. 2023)
// ============================================================================

export interface LoraMemoryEstimate {
  readonly fullParamsPerMatrix: number;
  readonly loraParamsPerMatrix: number;
  readonly trainableRatio: number;
  readonly fullFtVramGb: number;
  readonly loraVramGb: number;
  readonly qloraVramGb: number;
}

export function estimateLoraAndVram(params: {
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

export function dpoLoss(params: {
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

export interface A2AAgentCard {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly version: string;
  readonly skills: readonly { readonly id: string; readonly name: string }[];
  readonly securitySchemes?: Readonly<Record<string, { readonly type: string }>>;
}

export function validateA2AAgentCard(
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

export function parseMcpRfc9728Challenge(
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

export const FORBIDDEN_SQL_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|EXEC|EXECUTE|ATTACH|DETACH|PRAGMA|INTO\s+OUTFILE)\b/i;

export function validateReadOnlySql(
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

export interface RouteDecision {
  readonly tier: 'fast' | 'frontier';
  readonly estimatedCostUsd: number;
}

export function routeWithCascade(params: {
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

export interface ToolDef {
  readonly name: string;
  readonly description: string;
}

export function dynamicToolSearch(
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
