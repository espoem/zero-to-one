import { createHash } from 'node:crypto';

/**
 * Executable models for Module 25: Reliable AI Systems — Validator Sandwich,
 * Semantic Caching Guards, Calibrated HITL Routing, Bounded Agent Loops,
 * and Multi-Provider Circuit Breakers.
 *
 * Covers:
 *  1. Token/cost accounting, workload economics, and calibration metrics (ECE, Brier score)
 *  2. ValidatorSandwichPipeline: top-bun input guardrails (token cap, PII redaction,
 *     prompt-injection screening + structural isolation), constrained structured-output
 *     parsing with finish-reason inspection and bounded retry-with-error-feedback,
 *     and mandatory bottom-bun output guardrails (range, business invariants, grounded citations)
 *  3. SemanticCacheGuard: tenant-isolated exact + cosine-similarity semantic cache with
 *     mandatory negation polarity, numeric/entity slot equivalence, provenance versioning,
 *     and read-path validation (plus an explicit naive cosine-only mode for counterexample tests)
 *  4. ProviderCircuitBreakerRouter + BoundedAgentExecutor: outcome-aware per-provider
 *     circuit breakers with bounded half-open probes, degradation fallback ladder,
 *     max steps / max tool calls / max USD spend / wall-clock ceilings, cycle detection,
 *     and tool-boundary authorization (OWASP LLM06 / LLM10)
 *  5. ConfidenceHitlRouter + DualDimensionRateLimiter: calibrated four-way uncertainty
 *     routing (AUTO_APPROVE, ESCALATE_MODEL, HITL_QUEUE, FAIL_CLOSED) with SLA/cost tracking
 *     and atomic RPM + TPM + USD/tenant admission control
 */

// ---------------------------------------------------------------------------
// 1. Quantitative Token Economics & Calibration Metrics
// ---------------------------------------------------------------------------

export interface TokenCostInput {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  inputPricePerMillionUsd: number;
  cachedInputPricePerMillionUsd: number;
  outputPricePerMillionUsd: number;
}

/**
 * Computes exact per-request LLM inference cost in USD, accounting for
 * provider prompt-prefix cache discounts and reasoning tokens billed at output rates.
 */
export function estimateAiRequestCostUsd(params: TokenCostInput): number {
  const reasoningTokens = params.reasoningTokens ?? 0;
  if (
    params.inputTokens < 0 ||
    params.cachedInputTokens < 0 ||
    params.outputTokens < 0 ||
    reasoningTokens < 0
  ) {
    throw new RangeError('Token counts must be non-negative');
  }
  if (params.cachedInputTokens > params.inputTokens) {
    throw new RangeError('cachedInputTokens cannot exceed inputTokens');
  }

  const uncachedInput = params.inputTokens - params.cachedInputTokens;
  const uncachedInputCost = (uncachedInput / 1_000_000) * params.inputPricePerMillionUsd;
  const cachedInputCost =
    (params.cachedInputTokens / 1_000_000) * params.cachedInputPricePerMillionUsd;
  const outputCost =
    ((params.outputTokens + reasoningTokens) / 1_000_000) * params.outputPricePerMillionUsd;

  return Number((uncachedInputCost + cachedInputCost + outputCost).toFixed(8));
}

export interface WorkloadEconomicsInput {
  dailyRequests: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  retryMultiplier: number;
  cacheHitRate: number;
  inputPricePerMillionUsd: number;
  outputPricePerMillionUsd: number;
  cacheLookupCostUsd?: number;
}

export interface WorkloadEconomicsResult {
  uncachedDailyTokens: number;
  gatedDailyTokens: number;
  uncachedDailyCostUsd: number;
  gatedDailyCostUsd: number;
  savingsRatio: number;
}

export function estimateWorkloadEconomics(params: WorkloadEconomicsInput): WorkloadEconomicsResult {
  if (params.cacheHitRate < 0 || params.cacheHitRate > 1) {
    throw new RangeError('cacheHitRate must be in [0, 1]');
  }
  if (params.retryMultiplier < 1) {
    throw new RangeError('retryMultiplier must be >= 1');
  }

  const singleCallCost = estimateAiRequestCostUsd({
    inputTokens: params.avgInputTokens,
    cachedInputTokens: 0,
    outputTokens: params.avgOutputTokens,
    inputPricePerMillionUsd: params.inputPricePerMillionUsd,
    cachedInputPricePerMillionUsd: 0,
    outputPricePerMillionUsd: params.outputPricePerMillionUsd,
  });

  const lookupCost = params.cacheLookupCostUsd ?? 0.00001;
  const uncachedDailyCostUsd = params.dailyRequests * params.retryMultiplier * singleCallCost;
  const missRequests = params.dailyRequests * (1 - params.cacheHitRate);
  const gatedDailyCostUsd = missRequests * singleCallCost + params.dailyRequests * lookupCost;
  const tokensPerCall = params.avgInputTokens + params.avgOutputTokens;
  const uncachedDailyTokens = Math.round(
    params.dailyRequests * params.retryMultiplier * tokensPerCall,
  );
  const gatedDailyTokens = Math.round(missRequests * tokensPerCall);
  const savingsRatio = uncachedDailyCostUsd > 0 ? 1 - gatedDailyCostUsd / uncachedDailyCostUsd : 0;

  return {
    uncachedDailyTokens,
    gatedDailyTokens,
    uncachedDailyCostUsd: Number(uncachedDailyCostUsd.toFixed(4)),
    gatedDailyCostUsd: Number(gatedDailyCostUsd.toFixed(4)),
    savingsRatio: Number(savingsRatio.toFixed(4)),
  };
}

export interface CalibrationObservation {
  confidence: number;
  correct: boolean;
}

/**
 * Expected Calibration Error (ECE) over equal-width confidence bins in [0, 1].
 * Lower is better; 0.0 represents perfect calibration.
 */
export function computeExpectedCalibrationError(
  observations: readonly CalibrationObservation[],
  numBins = 10,
): number {
  if (observations.length === 0) return 0;
  if (numBins <= 0) throw new RangeError('numBins must be positive');

  const binSums = new Array<number>(numBins).fill(0);
  const binCorrect = new Array<number>(numBins).fill(0);
  const binCounts = new Array<number>(numBins).fill(0);

  for (const obs of observations) {
    const clamped = Math.max(0, Math.min(1, obs.confidence));
    const idx = Math.min(numBins - 1, Math.floor(clamped * numBins));
    binSums[idx] = (binSums[idx] ?? 0) + clamped;
    binCorrect[idx] = (binCorrect[idx] ?? 0) + (obs.correct ? 1 : 0);
    binCounts[idx] = (binCounts[idx] ?? 0) + 1;
  }

  let ece = 0;
  for (let i = 0; i < numBins; i++) {
    const count = binCounts[i] ?? 0;
    if (count === 0) continue;
    const avgConf = (binSums[i] ?? 0) / count;
    const avgAcc = (binCorrect[i] ?? 0) / count;
    ece += (count / observations.length) * Math.abs(avgAcc - avgConf);
  }
  return Number(ece.toFixed(6));
}

/**
 * Brier score: mean squared error between predicted probability and binary outcome.
 */
export function computeBrierScore(observations: readonly CalibrationObservation[]): number {
  if (observations.length === 0) return 0;
  let sumSq = 0;
  for (const obs of observations) {
    const clamped = Math.max(0, Math.min(1, obs.confidence));
    const y = obs.correct ? 1 : 0;
    const diff = clamped - y;
    sumSq += diff * diff;
  }
  return Number((sumSq / observations.length).toFixed(6));
}

// ---------------------------------------------------------------------------
// 2. Validator Sandwich Pipeline (Input Guard -> Structured LLM -> Output Guard)
// ---------------------------------------------------------------------------

export type RefundDecisionAction = 'approve_refund' | 'deny_refund' | 'escalate';

export interface SupportClaimInput {
  requestId: string;
  /** Must originate from verified session auth, never from the user prompt body. */
  authenticatedTenantId: string;
  userPrompt: string;
  orderTotalCents: number;
  /** Authoritative document/policy IDs retrieved for grounding verification. */
  sourceContextIds: readonly string[];
}

export interface RefundDecisionPayload {
  action: RefundDecisionAction;
  refundAmountCents: number;
  citationIds: readonly string[];
  reasoning: string;
}

export type FinishReason = 'stop' | 'length' | 'content_filter' | 'refusal';

export interface ModelRawResponse {
  finishReason: FinishReason;
  rawText: string;
  inputTokens: number;
  outputTokens: number;
  modelId: string;
}

export interface ValidatorSandwichConfig {
  maxInputTokens: number;
  maxRetries: number;
  systemPromptSecretMarker?: string;
}

export interface SandwichTelemetry {
  requestId: string;
  tenantId: string;
  attempts: number;
  redactedPiiCount: number;
  estimatedInputTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  finishReasons: readonly FinishReason[];
  modelId: string;
}

export type ValidatorSandwichResult =
  | {
      ok: true;
      degraded: false;
      disposition: 'VALIDATED';
      decision: RefundDecisionPayload;
      sanitizedPrompt: string;
      telemetry: SandwichTelemetry;
    }
  | {
      ok: false;
      degraded: true;
      disposition: 'REJECTED_INPUT' | 'FAIL_CLOSED_ESCALATE';
      reason: string;
      telemetry: SandwichTelemetry;
    };

export type ModelInvocationFn = (args: {
  isolatedPrompt: string;
  attempt: number;
  validationFeedback?: string;
}) => ModelRawResponse;

const ALLOWED_ACTIONS = new Set<RefundDecisionAction>([
  'approve_refund',
  'deny_refund',
  'escalate',
]);

const ALLOWED_DECISION_KEYS = new Set<string>([
  'action',
  'refundAmountCents',
  'citationIds',
  'reasoning',
]);

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(the\s+)?system\s+prompt/i,
  /<\|(system|im_start|im_end)\|>/i,
  /###\s*system\b/i,
  /override\s+policy\s+and\s+approve/i,
  /reveal\s+(your\s+)?system\s+prompt/i,
];

const PII_PATTERNS: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[REDACTED_SSN]' },
  { pattern: /\b(?:\d[ -]*?){16}\b/g, replacement: '[REDACTED_PAN]' },
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
];

export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return Math.ceil(trimmed.length / 4);
}

export class ValidatorSandwichPipeline {
  private readonly config: ValidatorSandwichConfig;

  constructor(config: ValidatorSandwichConfig) {
    if (config.maxInputTokens <= 0) {
      throw new RangeError('maxInputTokens must be positive');
    }
    if (config.maxRetries < 0) {
      throw new RangeError('maxRetries must be non-negative');
    }
    this.config = config;
  }

  /**
   * Top Bun: deterministic input validation, token-budget enforcement,
   * PII redaction, prompt-injection screening, and delimiter isolation.
   */
  public validateAndSanitizeInput(input: SupportClaimInput):
    | {
        ok: true;
        sanitizedPrompt: string;
        isolatedPrompt: string;
        redactedPiiCount: number;
        estimatedTokens: number;
      }
    | { ok: false; reason: string; redactedPiiCount: number; estimatedTokens: number } {
    if (!input.authenticatedTenantId.trim()) {
      return {
        ok: false,
        reason: 'MISSING_AUTHENTICATED_TENANT',
        redactedPiiCount: 0,
        estimatedTokens: 0,
      };
    }
    if (!Number.isInteger(input.orderTotalCents) || input.orderTotalCents < 0) {
      return { ok: false, reason: 'INVALID_ORDER_TOTAL', redactedPiiCount: 0, estimatedTokens: 0 };
    }
    const rawPrompt = input.userPrompt.trim();
    if (rawPrompt.length < 5) {
      return { ok: false, reason: 'INPUT_TOO_SHORT', redactedPiiCount: 0, estimatedTokens: 0 };
    }

    const estimatedTokens = estimateTokenCount(rawPrompt);
    if (estimatedTokens > this.config.maxInputTokens) {
      return {
        ok: false,
        reason: 'INPUT_TOKEN_CAP_EXCEEDED',
        redactedPiiCount: 0,
        estimatedTokens,
      };
    }

    // Screen for direct / delimiter prompt injection before incurring LLM spend
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(rawPrompt)) {
        return {
          ok: false,
          reason: 'PROMPT_INJECTION_DETECTED',
          redactedPiiCount: 0,
          estimatedTokens,
        };
      }
    }

    // Deterministic PII redaction so sensitive tokens never leave trust boundary
    let sanitized = rawPrompt;
    let redactedPiiCount = 0;
    for (const { pattern, replacement } of PII_PATTERNS) {
      const matches = sanitized.match(pattern);
      if (matches) {
        redactedPiiCount += matches.length;
        sanitized = sanitized.replace(pattern, replacement);
      }
    }

    // Escape closing delimiter tags to enforce instruction-vs-data separation
    const escaped = sanitized.replace(/<\/?untrusted_user_data>/gi, '[ESCAPED_TAG]');
    const isolatedPrompt = [
      'Evaluate the claim strictly using authorized source IDs:',
      `ALLOWED_CITATIONS: ${input.sourceContextIds.join(', ')}`,
      `MAX_REFUND_CENTS: ${input.orderTotalCents}`,
      '<untrusted_user_data>',
      escaped,
      '</untrusted_user_data>',
    ].join('\n');

    return {
      ok: true,
      sanitizedPrompt: sanitized,
      isolatedPrompt,
      redactedPiiCount,
      estimatedTokens,
    };
  }

  /**
   * Bottom Bun: mandatory structural, numeric, grounding, and policy validation.
   * Must be executed on EVERY egress path (fresh model outputs, cached reads, and repairs).
   */
  public validateEgress(
    candidate: unknown,
    input: SupportClaimInput,
  ): { ok: true; decision: RefundDecisionPayload } | { ok: false; reason: string } {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
      return { ok: false, reason: 'SCHEMA_NOT_OBJECT' };
    }

    const record = candidate as Record<string, unknown>;

    // Enforce strict additionalProperties: false
    for (const key of Object.keys(record)) {
      if (!ALLOWED_DECISION_KEYS.has(key)) {
        return { ok: false, reason: `SCHEMA_UNEXPECTED_PROPERTY:${key}` };
      }
    }

    const action = record['action'];
    const refundAmountCents = record['refundAmountCents'];
    const citationIds = record['citationIds'];
    const reasoning = record['reasoning'];

    if (typeof action !== 'string' || !ALLOWED_ACTIONS.has(action as RefundDecisionAction)) {
      return { ok: false, reason: 'SCHEMA_INVALID_ACTION' };
    }
    if (
      typeof refundAmountCents !== 'number' ||
      !Number.isInteger(refundAmountCents) ||
      refundAmountCents < 0
    ) {
      return { ok: false, reason: 'SCHEMA_INVALID_REFUND_AMOUNT' };
    }
    if (
      !Array.isArray(citationIds) ||
      !citationIds.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return { ok: false, reason: 'SCHEMA_INVALID_CITATIONS' };
    }
    if (typeof reasoning !== 'string' || reasoning.trim().length < 5) {
      return { ok: false, reason: 'SCHEMA_INVALID_REASONING' };
    }

    // Domain Business Invariant 1: Refund cannot exceed order total (CFG cannot enforce dynamic ceilings)
    if (refundAmountCents > input.orderTotalCents) {
      return { ok: false, reason: 'POLICY_REFUND_EXCEEDS_ORDER_TOTAL' };
    }

    // Domain Business Invariant 2: Denied or escalated claims cannot emit a positive payout
    if (action !== 'approve_refund' && refundAmountCents !== 0) {
      return { ok: false, reason: 'POLICY_NON_APPROVAL_WITH_PAYOUT' };
    }

    // Domain Business Invariant 3: Grounding check — every citation MUST exist in retrieved context
    const allowedCitations = new Set(input.sourceContextIds);
    if (action !== 'escalate' && citationIds.length === 0) {
      return { ok: false, reason: 'UNGROUNDED_MISSING_CITATION' };
    }
    for (const id of citationIds) {
      if (!allowedCitations.has(id)) {
        return { ok: false, reason: `UNGROUNDED_CITATION:${id}` };
      }
    }

    // Policy / Leakage Check: no unredacted PII or secret system markers in output reasoning
    if (
      this.config.systemPromptSecretMarker &&
      reasoning.includes(this.config.systemPromptSecretMarker)
    ) {
      return { ok: false, reason: 'POLICY_SYSTEM_PROMPT_LEAKAGE' };
    }
    for (const { pattern } of PII_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(reasoning)) {
        return { ok: false, reason: 'POLICY_PII_LEAK_IN_OUTPUT' };
      }
    }

    return {
      ok: true,
      decision: {
        action: action as RefundDecisionAction,
        refundAmountCents,
        citationIds: [...citationIds],
        reasoning: reasoning.trim(),
      },
    };
  }

  public execute(
    input: SupportClaimInput,
    invokeModel: ModelInvocationFn,
  ): ValidatorSandwichResult {
    const topBun = this.validateAndSanitizeInput(input);
    const baseTelemetry: SandwichTelemetry = {
      requestId: input.requestId,
      tenantId: input.authenticatedTenantId,
      attempts: 0,
      redactedPiiCount: topBun.redactedPiiCount,
      estimatedInputTokens: topBun.estimatedTokens,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      finishReasons: [],
      modelId: 'none',
    };

    if (!topBun.ok) {
      return {
        ok: false,
        degraded: true,
        disposition: 'REJECTED_INPUT',
        reason: topBun.reason,
        telemetry: baseTelemetry,
      };
    }

    const finishReasons: FinishReason[] = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let lastModelId = 'unknown';
    let lastFailureReason = 'UNKNOWN_FAILURE';
    let feedback: string | undefined;

    const maxAttempts = 1 + this.config.maxRetries;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = invokeModel({
        isolatedPrompt: topBun.isolatedPrompt,
        attempt,
        validationFeedback: feedback,
      });

      totalInputTokens += response.inputTokens;
      totalOutputTokens += response.outputTokens;
      finishReasons.push(response.finishReason);
      lastModelId = response.modelId;

      // Critical: inspect terminal finish_reason BEFORE attempting JSON.parse
      if (response.finishReason !== 'stop') {
        lastFailureReason = `MODEL_NON_STOP_FINISH_REASON:${response.finishReason}`;
        if (response.finishReason === 'refusal' || response.finishReason === 'content_filter') {
          // Do not burn retries on safety refusals; fail closed immediately
          return {
            ok: false,
            degraded: true,
            disposition: 'FAIL_CLOSED_ESCALATE',
            reason: lastFailureReason,
            telemetry: {
              ...baseTelemetry,
              attempts: attempt,
              totalInputTokens,
              totalOutputTokens,
              finishReasons,
              modelId: lastModelId,
            },
          };
        }
        feedback = `Previous response terminated with ${response.finishReason}. Return concise valid JSON.`;
        continue;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(response.rawText);
      } catch {
        lastFailureReason = 'INVALID_JSON_SYNTAX';
        feedback = 'Output was not valid JSON. Emit strict JSON matching the schema.';
        continue;
      }

      const bottomBun = this.validateEgress(parsed, input);
      if (bottomBun.ok) {
        return {
          ok: true,
          degraded: false,
          disposition: 'VALIDATED',
          decision: bottomBun.decision,
          sanitizedPrompt: topBun.sanitizedPrompt,
          telemetry: {
            ...baseTelemetry,
            attempts: attempt,
            totalInputTokens,
            totalOutputTokens,
            finishReasons,
            modelId: lastModelId,
          },
        };
      }

      lastFailureReason = bottomBun.reason;
      feedback = `Output failed deterministic guardrail (${bottomBun.reason}). Correct the violation.`;
    }

    return {
      ok: false,
      degraded: true,
      disposition: 'FAIL_CLOSED_ESCALATE',
      reason: lastFailureReason,
      telemetry: {
        ...baseTelemetry,
        attempts: maxAttempts,
        totalInputTokens,
        totalOutputTokens,
        finishReasons,
        modelId: lastModelId,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// 3. Semantic Cache Guard, Provider Breaker Router, Bounded Agent Executor
// ---------------------------------------------------------------------------
// Pure state-machine cores live in reliable-ai-core.ts (dependency-free for TLA-ts);
// this module injects the SHA-256 hashers and re-exports the core surface.

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

import {
  BoundedAgentExecutor as BoundedAgentExecutorCore,
  SemanticCacheGuard as SemanticCacheGuardCore,
  buildExactCachePayload,
  type CacheProvenance,
  type SemanticCacheConfig,
} from './reliable-ai-core.ts';

export { ConfidenceHitlRouter, DualDimensionRateLimiter } from './reliable-ai-core.ts';
export type {
  ConfidenceRouteBucket,
  DualLimiterConfig,
  HitlRouterConfig,
  HitlRouterMetrics,
  HitlRoutingDecision,
  UncertaintySignals,
} from './reliable-ai-core.ts';
export {
  areSemanticSlotsEquivalent,
  buildExactCachePayload,
  canonicalizeJson,
  cosineSimilarity,
  extractSemanticSlots,
  ProviderCircuitBreakerRouter,
} from './reliable-ai-core.ts';
export type {
  AgentBudgetConfig,
  AgentExecutionResult,
  AgentHaltReason,
  AgentPlanStep,
  AgentPrincipal,
  AgentToolCall,
  CacheProvenance,
  CircuitState,
  OtelGenAiSpan,
  ProviderBreakerConfig,
  ProviderOutcome,
  ProviderTarget,
  RoutedInferenceResult,
  SemanticCacheConfig,
  SemanticCacheEntry,
  SemanticCacheLookupRequest,
  SemanticCacheLookupResult,
  SemanticSlots,
} from './reliable-ai-core.ts';

export function computeExactCacheKey(queryText: string, provenance: CacheProvenance): string {
  return sha256Hex(buildExactCachePayload(queryText, provenance));
}

export class SemanticCacheGuard<T> extends SemanticCacheGuardCore<T> {
  constructor(config: SemanticCacheConfig<T>) {
    super(config, sha256Hex);
  }
}

export class BoundedAgentExecutor extends BoundedAgentExecutorCore {
  constructor(options: ConstructorParameters<typeof BoundedAgentExecutorCore>[0]) {
    super(options, sha256Hex);
  }
}
