/**
 * Deterministic proofs for the Instagram-corpus deltas in AI Engineering Modules 03-06:
 * Corrective RAG grading gate, tool-pair compaction, bounded evaluator-optimizer loop,
 * illustrative call-count estimates, gateway routing arithmetic, agent context growth,
 * and evaluation detection sensitivity.
 */

export interface RagDoc {
  id: string;
  text: string;
}

export interface RagResult {
  status: 'answered' | 'abstained';
  answer: string;
  usedFallback: boolean;
  answerCalls: number;
  attempts: number;
  citedIds: string[];
}

export interface RagOptions {
  generate: (query: string, docs: RagDoc[]) => string;
  rewrite: (query: string, attempt: number) => string;
  refine: (
    query: string,
    docs: RagDoc[],
    grade: (query: string, doc: RagDoc) => number,
    threshold: number,
  ) => RagDoc[];
  maxRetries: number;
}

export function correctiveRagAnswer(
  query: string,
  primary: RagDoc[],
  fallbackRetrieval: (query: string, attempt: number) => RagDoc[],
  grade: (query: string, doc: RagDoc) => number,
  tauHigh: number,
  tauLow: number,
  options: RagOptions,
): RagResult {
  if (tauLow > tauHigh) throw new RangeError('tauLow must be <= tauHigh');
  let q = query;
  let answerCalls = 0;
  let attempts = 0;
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    attempts += 1;
    const candidates = attempt === 0 ? primary : fallbackRetrieval(q, attempt);
    const usedFallback = attempt > 0;
    const correct = candidates.filter((doc) => grade(q, doc) >= tauHigh);
    if (correct.length > 0) {
      const refined = options.refine(q, correct, grade, tauHigh);
      if (refined.length > 0) {
        answerCalls += 1;
        return {
          status: 'answered',
          answer: options.generate(q, refined),
          usedFallback,
          answerCalls,
          attempts,
          citedIds: refined.map((doc) => doc.id),
        };
      }
    }
    const ambiguous = candidates.filter((doc) => {
      const score = grade(q, doc);
      return score >= tauLow && score < tauHigh;
    });
    if (ambiguous.length > 0) {
      const refinedInternal = options.refine(q, ambiguous, grade, tauLow);
      const external = fallbackRetrieval(q, attempt).filter((doc) => grade(q, doc) >= tauLow);
      const combined: RagDoc[] = [];
      const seen = new Set<string>();
      for (const doc of [...refinedInternal, ...external]) {
        if (!seen.has(doc.id)) {
          seen.add(doc.id);
          combined.push(doc);
        }
      }
      if (combined.length > 0) {
        answerCalls += 1;
        return {
          status: 'answered',
          answer: options.generate(q, combined),
          usedFallback,
          answerCalls,
          attempts,
          citedIds: combined.map((doc) => doc.id),
        };
      }
    }
    if (attempt === options.maxRetries) break;
    const nextQuery = options.rewrite(q, attempt);
    if (nextQuery.trim() === '' || nextQuery === q) break;
    q = nextQuery;
  }
  return {
    status: 'abstained',
    answer: 'INSUFFICIENT_EVIDENCE',
    usedFallback: false,
    answerCalls,
    attempts,
    citedIds: [],
  };
}

export interface ToolBlock {
  type: 'tool_use' | 'tool_result' | 'text';
  id?: string;
  toolUseId?: string;
}

export interface HistoryMessage {
  role: 'user' | 'assistant';
  blocks: ToolBlock[];
}

export function compactToolPairs(history: HistoryMessage[], keepPairs: number): HistoryMessage[] {
  const result = history.map((message) => ({ role: message.role, blocks: [...message.blocks] }));
  const allUses = result.flatMap((message) =>
    message.blocks.flatMap((block) => (block.type === 'tool_use' && block.id ? [block.id] : [])),
  );
  const allResults = new Set(
    result.flatMap((message) =>
      message.blocks.flatMap((block) =>
        block.type === 'tool_result' && block.toolUseId ? [block.toolUseId] : [],
      ),
    ),
  );
  const completePairIds = allUses.filter((id) => allResults.has(id));
  const pendingId = allUses.find((id) => !allResults.has(id));
  while (completePairIds.length > keepPairs) {
    const oldest = completePairIds.shift();
    if (!oldest) break;
    for (let i = result.length - 1; i >= 0; i--) {
      const message = result[i]!;
      const filtered = message.blocks.filter(
        (block) => block.id !== oldest && block.toolUseId !== oldest,
      );
      if (filtered.length === 0) {
        result.splice(i, 1);
      } else {
        message.blocks = filtered;
      }
    }
  }
  // Never delete a trailing in-flight tool_use; its future result would become an orphan.
  if (pendingId) {
    const stillPresent = result.some((message) =>
      message.blocks.some((block) => block.type === 'tool_use' && block.id === pendingId),
    );
    if (!stillPresent) throw new Error('compaction dropped pending tool_use');
  }
  return result;
}

export function toolHistoryIsValid(history: HistoryMessage[], allowPendingTail = false): boolean {
  const uses: string[] = [];
  const results = new Set<string>();
  const toolBlocks: Array<{ type: 'tool_use' | 'tool_result'; id: string }> = [];
  for (const message of history) {
    for (const block of message.blocks) {
      if (block.type === 'tool_use') {
        if (!block.id || uses.includes(block.id)) return false;
        uses.push(block.id);
        toolBlocks.push({ type: 'tool_use', id: block.id });
      } else if (block.type === 'tool_result') {
        if (!block.toolUseId) return false;
        if (!uses.includes(block.toolUseId)) return false;
        if (results.has(block.toolUseId)) return false;
        results.add(block.toolUseId);
        toolBlocks.push({ type: 'tool_result', id: block.toolUseId });
      }
    }
  }
  const unmatched = uses.filter((id) => !results.has(id));
  if (unmatched.length === 0) return true;
  if (!allowPendingTail) return false;
  const unmatchedSet = new Set(unmatched);
  // A trailing in-flight assistant turn may contain a parallel batch of pending tool_use blocks.
  const trailing = toolBlocks.slice(toolBlocks.length - unmatched.length);
  return (
    trailing.length === unmatched.length &&
    trailing.every((block) => block.type === 'tool_use' && unmatchedSet.has(block.id))
  );
}

export interface OptimizerResult {
  passed: boolean;
  draft: string;
  iterations: number;
  totalCalls: number;
}

export function runEvaluatorOptimizer(
  objective: string,
  initialDraft: string,
  generate: (objective: string, draft: string, feedback: string) => string,
  evaluate: (objective: string, draft: string) => { passed: boolean; feedback: string },
  maxIter: number,
): OptimizerResult {
  if (maxIter < 1) throw new RangeError('maxIter must be >= 1');
  let draft = initialDraft;
  let totalCalls = 1;
  for (let iteration = 1; iteration <= maxIter; iteration++) {
    const verdict = evaluate(objective, draft);
    if (verdict.passed) {
      return { passed: true, draft, iterations: iteration, totalCalls };
    }
    if (iteration === maxIter) break;
    const next = generate(objective, draft, verdict.feedback);
    totalCalls += 1;
    if (next === draft) break;
    draft = next;
  }
  return { passed: false, draft, iterations: maxIter, totalCalls };
}

export interface IllustrativeCallEstimate {
  pattern: string;
  typicalModelCalls: string;
  note: string;
}

export const ILLUSTRATIVE_CALL_ESTIMATES: readonly IllustrativeCallEstimate[] = [
  {
    pattern: 'answer-cache',
    typicalModelCalls: '0',
    note: 'exact cache hit returns without a call',
  },
  { pattern: 'small-model', typicalModelCalls: '1', note: 'one short low-cost call' },
  {
    pattern: 'prompt-cache',
    typicalModelCalls: '1',
    note: 'long stable prefix reused at lower input price',
  },
  {
    pattern: 'single-big-call',
    typicalModelCalls: '1',
    note: 'one frontier call with a large prompt',
  },
  { pattern: 'rag', typicalModelCalls: '1', note: 'retrieve first, then one grounded call' },
  {
    pattern: 'tool-call',
    typicalModelCalls: '2+',
    note: 'model call, tool execution, next model call',
  },
  {
    pattern: 'json-retry',
    typicalModelCalls: '1..k',
    note: 'conditional on validation failure and retry cap',
  },
  {
    pattern: 'reflection',
    typicalModelCalls: '2..k',
    note: 'draft plus bounded critique/fix rounds',
  },
  { pattern: 'agent-loop', typicalModelCalls: '1..S_max', note: 'bounded by step/cost budgets' },
  {
    pattern: 'agent-debate',
    typicalModelCalls: 'participants * rounds',
    note: 'multiple agents argue before a judge or merge',
  },
];

export function blendedModelCost(
  easyShare: number,
  cheapCostUsd: number,
  frontierCostUsd: number,
): number {
  if (easyShare < 0 || easyShare > 1) throw new RangeError('easyShare must be within [0, 1]');
  if (cheapCostUsd < 0 || frontierCostUsd < 0) throw new RangeError('costs must be non-negative');
  return easyShare * cheapCostUsd + (1 - easyShare) * frontierCostUsd;
}

export function cascadingBlendedCost(
  easyShare: number,
  cheapCostUsd: number,
  frontierCostUsd: number,
): number {
  if (easyShare < 0 || easyShare > 1) throw new RangeError('easyShare must be within [0, 1]');
  if (cheapCostUsd < 0 || frontierCostUsd < 0) throw new RangeError('costs must be non-negative');
  const hardShare = 1 - easyShare;
  return easyShare * cheapCostUsd + hardShare * (cheapCostUsd + frontierCostUsd);
}

export function agentInputTokens(
  totalSteps: number,
  initialTokens: number,
  deltaPerStep: number,
): number {
  if (totalSteps <= 0) return 0;
  return totalSteps * initialTokens + (totalSteps * (totalSteps - 1) * deltaPerStep) / 2;
}

export function agentInputTokensLoop(
  totalSteps: number,
  initialTokens: number,
  deltaPerStep: number,
): number {
  let total = 0;
  for (let k = 0; k < totalSteps; k++) total += initialTokens + k * deltaPerStep;
  return total;
}

export const Z_95 = 1.959963984540054;
export const Z_80 = 0.8416212335729143;

export function normalCiHalfWidth(proportion: number, n: number, z: number = Z_95): number {
  return z * Math.sqrt((proportion * (1 - proportion)) / n);
}

export function twoProportionSampleSizePerGroup(
  p1: number,
  p2: number,
  delta: number,
  powerZ: number,
  alphaZ: number = Z_95,
): number {
  const variance = p1 * (1 - p1) + p2 * (1 - p2);
  return Math.ceil(((alphaZ + powerZ) ** 2 * variance) / delta ** 2);
}

export function pairedProportionSampleSizePairs(
  discordantRate: number,
  delta: number,
  alphaZ: number = Z_95,
  powerZ: number = Z_80,
): number {
  if (discordantRate <= delta ** 2) {
    throw new RangeError('discordant rate must exceed delta^2 for the McNemar power approximation');
  }
  const numerator =
    (alphaZ * Math.sqrt(discordantRate) + powerZ * Math.sqrt(discordantRate - delta ** 2)) ** 2;
  return Math.ceil(numerator / delta ** 2);
}

export function twoProportionCiHalfWidth(p1: number, p2: number, nPerGroup: number): number {
  return Z_95 * Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / nPerGroup);
}
