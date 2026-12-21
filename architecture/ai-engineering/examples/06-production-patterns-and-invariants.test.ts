import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

/**
 * Deterministic proofs for the Instagram-corpus deltas in AI Engineering Modules 03-06:
 * Corrective RAG grading gate, tool-pair compaction, bounded evaluator-optimizer loop,
 * illustrative call-count estimates, gateway routing arithmetic, agent context growth,
 * and evaluation detection sensitivity.
 */

interface RagDoc {
  id: string;
  text: string;
}

interface RagResult {
  status: 'answered' | 'abstained';
  answer: string;
  usedFallback: boolean;
  answerCalls: number;
  attempts: number;
  citedIds: string[];
}

interface RagOptions {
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

function correctiveRagAnswer(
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

interface ToolBlock {
  type: 'tool_use' | 'tool_result' | 'text';
  id?: string;
  toolUseId?: string;
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  blocks: ToolBlock[];
}

function compactToolPairs(history: HistoryMessage[], keepPairs: number): HistoryMessage[] {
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

function toolHistoryIsValid(history: HistoryMessage[], allowPendingTail = false): boolean {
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

interface OptimizerResult {
  passed: boolean;
  draft: string;
  iterations: number;
  totalCalls: number;
}

function runEvaluatorOptimizer(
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

interface IllustrativeCallEstimate {
  pattern: string;
  typicalModelCalls: string;
  note: string;
}

const ILLUSTRATIVE_CALL_ESTIMATES: readonly IllustrativeCallEstimate[] = [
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

function blendedModelCost(
  easyShare: number,
  cheapCostUsd: number,
  frontierCostUsd: number,
): number {
  if (easyShare < 0 || easyShare > 1) throw new RangeError('easyShare must be within [0, 1]');
  if (cheapCostUsd < 0 || frontierCostUsd < 0) throw new RangeError('costs must be non-negative');
  return easyShare * cheapCostUsd + (1 - easyShare) * frontierCostUsd;
}

function cascadingBlendedCost(
  easyShare: number,
  cheapCostUsd: number,
  frontierCostUsd: number,
): number {
  if (easyShare < 0 || easyShare > 1) throw new RangeError('easyShare must be within [0, 1]');
  if (cheapCostUsd < 0 || frontierCostUsd < 0) throw new RangeError('costs must be non-negative');
  const hardShare = 1 - easyShare;
  return easyShare * cheapCostUsd + hardShare * (cheapCostUsd + frontierCostUsd);
}

function agentInputTokens(totalSteps: number, initialTokens: number, deltaPerStep: number): number {
  if (totalSteps <= 0) return 0;
  return totalSteps * initialTokens + (totalSteps * (totalSteps - 1) * deltaPerStep) / 2;
}

function agentInputTokensLoop(
  totalSteps: number,
  initialTokens: number,
  deltaPerStep: number,
): number {
  let total = 0;
  for (let k = 0; k < totalSteps; k++) total += initialTokens + k * deltaPerStep;
  return total;
}

const Z_95 = 1.959963984540054;
const Z_80 = 0.8416212335729143;

function normalCiHalfWidth(proportion: number, n: number, z: number = Z_95): number {
  return z * Math.sqrt((proportion * (1 - proportion)) / n);
}

function twoProportionSampleSizePerGroup(
  p1: number,
  p2: number,
  delta: number,
  powerZ: number,
  alphaZ: number = Z_95,
): number {
  const variance = p1 * (1 - p1) + p2 * (1 - p2);
  return Math.ceil(((alphaZ + powerZ) ** 2 * variance) / delta ** 2);
}

function pairedProportionSampleSizePairs(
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

function twoProportionCiHalfWidth(p1: number, p2: number, nPerGroup: number): number {
  return Z_95 * Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / nPerGroup);
}

describe('Corrective RAG grading gate', () => {
  const makeDocs = (prefix: string, scores: number[]): RagDoc[] =>
    scores.map((_, i) => ({ id: `${prefix}-${i}`, text: `${prefix} text ${i}` }));
  const scoreMap =
    (map: Record<string, number>) =>
    (_q: string, doc: RagDoc): number =>
      map[doc.id] ?? 0;
  const identityRefine: RagOptions['refine'] = (_q, docs) => docs;
  const makeOptions = (overrides: Partial<RagOptions> = {}): RagOptions => ({
    generate: (_q, docs) => docs.map((doc) => doc.id).join(','),
    rewrite: (q, attempt) => `${q}#${attempt + 1}`,
    refine: identityRefine,
    maxRetries: 1,
    ...overrides,
  });

  it('Correct primary evidence is strip-refined once and never calls fallback', () => {
    let generateCalls = 0;
    let fallbackCalls = 0;
    let refineCalls = 0;
    const grade = scoreMap({ 'p-0': 0.9, 'p-1': 0.2 });
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.9, 0.2]),
      () => {
        fallbackCalls += 1;
        return [];
      },
      grade,
      0.8,
      0.5,
      makeOptions({
        generate: (_q, docs) => {
          generateCalls += 1;
          return docs.map((doc) => doc.id).join(',');
        },
        refine: (_q, docs) => {
          refineCalls += 1;
          return docs;
        },
      }),
    );
    assert.equal(result.status, 'answered');
    assert.equal(result.usedFallback, false);
    assert.equal(result.attempts, 1);
    assert.equal(result.answerCalls, 1);
    assert.equal(generateCalls, 1);
    assert.equal(refineCalls, 1);
    assert.deepEqual(result.citedIds, ['p-0']);
    assert.equal(result.answer, 'p-0');
    assert.equal(fallbackCalls, 0);
  });

  it('Incorrect primary rewrites and uses passing fallback evidence', () => {
    let fallbackCalls = 0;
    const grade = scoreMap({ 'p-0': 0.2, 'p-1': 0.4, 'f-0': 0.9, 'f-1': 0.95 });
    const queries: string[] = [];
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.2, 0.4]),
      (query) => {
        fallbackCalls += 1;
        queries.push(query);
        return makeDocs('f', [0.9, 0.95]);
      },
      grade,
      0.8,
      0.5,
      makeOptions(),
    );
    assert.equal(result.status, 'answered');
    assert.equal(result.usedFallback, true);
    assert.equal(result.attempts, 2);
    assert.equal(result.answerCalls, 1);
    assert.deepEqual(result.citedIds, ['f-0', 'f-1']);
    assert.equal(result.answer, 'f-0,f-1');
    assert.equal(fallbackCalls, 1);
    assert.deepEqual(queries, ['q#1']);
  });

  it('present fallback that still misses abstains with zero actual generate calls', () => {
    let generateCalls = 0;
    const grade = scoreMap({ 'p-0': 0.2, 'f-0': 0.1 });
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.2]),
      () => makeDocs('f', [0.1]),
      grade,
      0.8,
      0.5,
      makeOptions({
        generate: (_q, docs) => {
          generateCalls += 1;
          return docs.map((doc) => doc.id).join(',');
        },
      }),
    );
    assert.equal(result.status, 'abstained');
    assert.equal(result.answer, 'INSUFFICIENT_EVIDENCE');
    assert.equal(result.answerCalls, 0);
    assert.equal(generateCalls, 0);
    assert.deepEqual(result.citedIds, []);
  });

  it('boundary grade exactly equal to tauHigh is accepted through strip refinement', () => {
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.8]),
      () => [],
      scoreMap({ 'p-0': 0.8 }),
      0.8,
      0.5,
      makeOptions({ maxRetries: 0 }),
    );
    assert.equal(result.status, 'answered');
    assert.deepEqual(result.citedIds, ['p-0']);
  });

  it('Ambiguous band refines internal strips and augments with external evidence', () => {
    let refineCalls = 0;
    const refinedDoc: RagDoc = { id: 'p-0::strips-1', text: 'kept strip' };
    const externalDoc: RagDoc = { id: 'web-0', text: 'external result' };
    const grade = scoreMap({ 'p-0': 0.65, 'web-0': 0.7 });
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.65]),
      () => [externalDoc, { id: 'web-low', text: 'low' }],
      grade,
      0.8,
      0.5,
      makeOptions({
        refine: () => {
          refineCalls += 1;
          return [refinedDoc];
        },
      }),
    );
    assert.equal(result.status, 'answered');
    assert.equal(result.usedFallback, false);
    assert.equal(refineCalls, 1);
    assert.deepEqual(result.citedIds, ['p-0::strips-1', 'web-0']);

    const missed = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.65]),
      () => makeDocs('f', [0.2]),
      scoreMap({ 'p-0': 0.65, 'f-0': 0.2 }),
      0.8,
      0.5,
      makeOptions({ refine: () => [] }),
    );
    assert.equal(missed.status, 'abstained');
    assert.equal(missed.answerCalls, 0);
  });

  it('multi-retry rewrites change the query and generate only once after two failed attempts', () => {
    const seenQueries: string[] = [];
    const grade = scoreMap({ 'p-0': 0.2, 'f1-0': 0.3, 'f2-0': 0.9 });
    const result = correctiveRagAnswer(
      'q',
      makeDocs('p', [0.2]),
      (query, attempt) => {
        seenQueries.push(query);
        return makeDocs(attempt === 1 ? 'f1' : 'f2', [attempt === 1 ? 0.3 : 0.9]);
      },
      grade,
      0.8,
      0.5,
      makeOptions({
        rewrite: (q, attempt) => `${q}-rewrite-${attempt + 1}`,
        maxRetries: 2,
      }),
    );
    assert.equal(result.status, 'answered');
    assert.equal(result.attempts, 3);
    assert.equal(result.answerCalls, 1);
    assert.equal(result.usedFallback, true);
    assert.deepEqual(result.citedIds, ['f2-0']);
    assert.deepEqual(seenQueries, ['q-rewrite-1', 'q-rewrite-1-rewrite-2']);
  });

  it('property: cited ids are accepted evidence and abstention has zero calls', () => {
    const scoreArrayArb = fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
      maxLength: 6,
    });
    fc.assert(
      fc.property(
        scoreArrayArb,
        scoreArrayArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (pScores, fScores, tau) => {
          const tauLow = tau;
          const tauHigh = Math.min(1, tau + 0.1);
          const primary = makeDocs('p', pScores);
          const fallback = makeDocs('f', fScores);
          const scores = new Map<string, number>([
            ...pScores.map((score, i) => [`p-${i}`, score] as const),
            ...fScores.map((score, i) => [`f-${i}`, score] as const),
          ]);
          let generateCalls = 0;
          const grade = (_q: string, doc: RagDoc): number => scores.get(doc.id) ?? 0;
          const result = correctiveRagAnswer(
            'q',
            primary,
            () => fallback,
            grade,
            tauHigh,
            tauLow,
            makeOptions({
              generate: (_q, docs) => {
                generateCalls += 1;
                return docs.map((doc) => doc.id).join(',');
              },
            }),
          );
          assert.equal(result.answerCalls, generateCalls);
          if (result.status === 'answered') {
            assert.equal(generateCalls, 1);
            for (const id of result.citedIds) {
              const doc = [...primary, ...fallback].find((item) => item.id === id);
              if (doc) assert.ok(grade('q', doc) >= tauLow);
            }
          } else {
            assert.equal(generateCalls, 0);
            assert.deepEqual(result.citedIds, []);
            for (const doc of [...primary, ...fallback]) assert.ok(grade('q', doc) < tauLow);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Tool-pair compaction invariant', () => {
  it('drops complete tool_use/tool_result pairs atomically and keeps the initial text', () => {
    const history: HistoryMessage[] = [
      { role: 'user', blocks: [{ type: 'text' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'a' }] },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'a' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'b' }] },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'b' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'c' }] },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'c' }] },
    ];
    const compacted = compactToolPairs(history, 1);
    assert.equal(toolHistoryIsValid(compacted), true);
    assert.deepEqual(
      compacted
        .flatMap((message) => message.blocks.map((block) => block.id ?? block.toolUseId))
        .filter(Boolean),
      ['c', 'c'],
    );
    assert.equal(compacted[0]!.blocks[0]!.type, 'text');
  });

  it('documents the last-1 cut counterexample and rejects duplicate or orphan blocks', () => {
    const orphan: HistoryMessage[] = [
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'b' }] },
    ];
    assert.equal(toolHistoryIsValid(orphan), false);

    const duplicateUse: HistoryMessage[] = [
      {
        role: 'assistant',
        blocks: [
          { type: 'tool_use', id: 'a' },
          { type: 'tool_use', id: 'a' },
        ],
      },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'a' }] },
    ];
    assert.equal(toolHistoryIsValid(duplicateUse), false);

    const duplicateResult: HistoryMessage[] = [
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'a' }] },
      {
        role: 'user',
        blocks: [
          { type: 'tool_result', toolUseId: 'a' },
          { type: 'tool_result', toolUseId: 'a' },
        ],
      },
    ];
    assert.equal(toolHistoryIsValid(duplicateResult), false);

    const resultBeforeUse: HistoryMessage[] = [
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'a' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'a' }] },
    ];
    assert.equal(toolHistoryIsValid(resultBeforeUse), false);
  });

  it('preserves one trailing pending tool_use even at keepPairs=0', () => {
    const history: HistoryMessage[] = [
      { role: 'user', blocks: [{ type: 'text' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'a' }] },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'a' }] },
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'pending' }] },
    ];
    const compacted = compactToolPairs(history, 0);
    assert.equal(toolHistoryIsValid(compacted, true), true);
    assert.deepEqual(
      compacted.flatMap((message) =>
        message.blocks.filter((block) => block.type !== 'text').map((block) => block.id),
      ),
      ['pending'],
    );
  });

  it('preserves a trailing parallel batch of pending tool_use blocks', () => {
    const history: HistoryMessage[] = [
      { role: 'assistant', blocks: [{ type: 'tool_use', id: 'done' }] },
      { role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'done' }] },
      {
        role: 'assistant',
        blocks: [
          { type: 'tool_use', id: 'pending-a' },
          { type: 'tool_use', id: 'pending-b' },
        ],
      },
    ];
    assert.equal(toolHistoryIsValid(history, true), true);
    assert.equal(toolHistoryIsValid(history, false), false);
    const compacted = compactToolPairs(history, 0);
    assert.equal(toolHistoryIsValid(compacted, true), true);
    assert.deepEqual(
      compacted.flatMap((message) =>
        message.blocks.filter((block) => block.type === 'tool_use').map((block) => block.id),
      ),
      ['pending-a', 'pending-b'],
    );
  });

  it('handles parallel calls in one assistant message and keeps order-valid results', () => {
    const history: HistoryMessage[] = [
      {
        role: 'assistant',
        blocks: [
          { type: 'tool_use', id: 'p1' },
          { type: 'tool_use', id: 'p2' },
        ],
      },
      {
        role: 'user',
        blocks: [
          { type: 'tool_result', toolUseId: 'p1' },
          { type: 'tool_result', toolUseId: 'p2' },
        ],
      },
    ];
    assert.equal(toolHistoryIsValid(history), true);
    assert.equal(toolHistoryIsValid(compactToolPairs(history, 1)), true);
    assert.equal(toolHistoryIsValid(compactToolPairs(history, 0)), true);
  });

  it('property: compacting valid histories with at most one pending tail stays valid and never increases pairs', () => {
    interface Scenario {
      pairs: number;
      pending: boolean;
      parallel: boolean;
      keep: number;
    }
    const scenarioArb = fc.record({
      pairs: fc.integer({ min: 0, max: 5 }),
      pending: fc.boolean(),
      parallel: fc.boolean(),
      keep: fc.integer({ min: 0, max: 6 }),
    });
    fc.assert(
      fc.property(scenarioArb, ({ pairs, pending, parallel, keep }: Scenario) => {
        const history: HistoryMessage[] = [{ role: 'user', blocks: [{ type: 'text' }] }];
        if (parallel && pairs > 0) {
          const uses = Array.from({ length: Math.min(pairs, 3) }, (_, i) => `t${i}`);
          history.push({
            role: 'assistant',
            blocks: uses.map((id) => ({ type: 'tool_use', id })),
          });
          history.push({
            role: 'user',
            blocks: uses.map((id) => ({ type: 'tool_result', toolUseId: id })),
          });
          for (let i = uses.length; i < pairs; i++) {
            history.push({ role: 'assistant', blocks: [{ type: 'tool_use', id: `t${i}` }] });
            history.push({ role: 'user', blocks: [{ type: 'tool_result', toolUseId: `t${i}` }] });
          }
        } else {
          for (let i = 0; i < pairs; i++) {
            history.push({ role: 'assistant', blocks: [{ type: 'tool_use', id: `t${i}` }] });
            history.push({ role: 'user', blocks: [{ type: 'tool_result', toolUseId: `t${i}` }] });
          }
        }
        if (pending) {
          history.push({
            role: 'assistant',
            blocks: [{ type: 'tool_use', id: 'pending' }],
          });
        }
        const beforeCompletePairs = pairs;
        const compacted = compactToolPairs(history, keep);
        assert.equal(toolHistoryIsValid(compacted, pending), true);
        const completePairsAfter = compacted.flatMap((m) =>
          m.blocks.filter((b) => b.type === 'tool_result'),
        ).length;
        assert.ok(completePairsAfter <= Math.min(beforeCompletePairs, keep));
      }),
      { numRuns: 150 },
    );
  });
});

describe('Evaluator-optimizer bounded loop', () => {
  it('stops on the first passing rubric and returns the accepted draft', () => {
    let generateCalls = 0;
    const result = runEvaluatorOptimizer(
      'write a parser',
      'draft-0',
      (_objective, _draft, feedback) => {
        generateCalls += 1;
        return `draft-${feedback.length}`;
      },
      (_objective, draft) =>
        draft === 'draft-0'
          ? { passed: false, feedback: 'fix edge case' }
          : { passed: true, feedback: '' },
      3,
    );
    assert.equal(result.passed, true);
    assert.equal(result.draft, 'draft-13');
    assert.equal(result.iterations, 2);
    assert.equal(result.totalCalls, 2);
    assert.equal(generateCalls, 1);
  });

  it('enforces maxIter and terminates early when the generator stops changing the draft', () => {
    const neverPasses = runEvaluatorOptimizer(
      'x',
      'draft',
      (_o, draft) => `${draft}!`,
      () => ({ passed: false, feedback: 'still wrong' }),
      3,
    );
    assert.equal(neverPasses.passed, false);
    assert.equal(neverPasses.iterations, 3);
    assert.equal(neverPasses.totalCalls, 3);

    const stuck = runEvaluatorOptimizer(
      'x',
      'draft',
      (_o, draft) => draft,
      () => ({ passed: false, feedback: 'still wrong' }),
      5,
    );
    assert.equal(stuck.passed, false);
    assert.equal(stuck.iterations, 5);
    assert.equal(stuck.totalCalls, 2);
    assert.throws(
      () =>
        runEvaluatorOptimizer(
          'x',
          'draft',
          (_o, draft) => draft,
          () => ({ passed: true, feedback: '' }),
          0,
        ),
      RangeError,
    );
  });
});

describe('Code execution with MCP context boundary', () => {
  it('filters large intermediate tool results before they enter the model context', () => {
    interface Row {
      id: number;
      status: 'pending' | 'done';
    }
    const rows: Row[] = Array.from({ length: 10_000 }, (_, id) => ({
      id,
      status: id % 2 === 0 ? 'pending' : 'done',
    }));
    const directContextRows = rows.length;
    const codeExecutionContextRows = (preview: number): number =>
      rows.filter((row) => row.status === 'pending').slice(0, preview).length;
    assert.equal(directContextRows, 10_000);
    assert.equal(codeExecutionContextRows(5), 5);
    assert.ok(codeExecutionContextRows(5) < directContextRows / 100);
  });
});

describe('Illustrative call-count estimates and LLM routing arithmetic', () => {
  it('illustrative call estimates: cache is zero calls and expensive patterns are unbounded/conditional', () => {
    const byPattern = new Map(
      ILLUSTRATIVE_CALL_ESTIMATES.map((row) => [row.pattern, row.typicalModelCalls]),
    );
    assert.equal(byPattern.get('answer-cache'), '0');
    assert.equal(byPattern.get('small-model'), '1');
    assert.equal(byPattern.get('agent-loop'), '1..S_max');
    assert.equal(byPattern.get('agent-debate'), 'participants * rounds');
  });

  it('70% traffic to a 10x cheaper model yields 0.37x blended cost and escalation form 0.40x', () => {
    const blended = blendedModelCost(0.7, 0.1, 1);
    assert.ok(Math.abs(blended - 0.37) < 1e-12);
    assert.ok(Math.abs((1 - blended) * 100 - 63) < 1e-9);

    const cascading = cascadingBlendedCost(0.7, 0.1, 1);
    assert.ok(Math.abs(cascading - 0.4) < 1e-12);
    assert.ok(Math.abs((1 - cascading) * 100 - 60) < 1e-9);
    assert.throws(() => blendedModelCost(1.1, 0.1, 1), RangeError);
    assert.throws(() => blendedModelCost(0.5, -0.1, 1), RangeError);
    assert.throws(() => cascadingBlendedCost(-0.1, 0.1, 1), RangeError);
  });

  it('property: in-range routing never exceeds frontier cost and stays above the cheap slice cost', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        (share, cheap, frontier) => {
          const cheapCost = Math.min(cheap, frontier);
          const blended = blendedModelCost(share, cheapCost, frontier);
          assert.ok(blended <= frontier + 1e-12);
          assert.ok(blended >= cheapCost - 1e-12);
          assert.ok(cascadingBlendedCost(share, cheapCost, frontier) >= blended - 1e-12);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Agent loop context growth', () => {
  it('10 steps with 2K initial and +2K per step consume 110K input tokens, not 20K', () => {
    assert.equal(agentInputTokens(10, 2_000, 2_000), 110_000);
    assert.equal(agentInputTokens(20, 2_000, 1_500), 325_000);
  });

  it('property: closed form equals direct per-step summation and is monotone in step count', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 10_000 }),
        (steps, initial, delta) => {
          const formula = agentInputTokens(steps, initial, delta);
          assert.equal(formula, agentInputTokensLoop(steps, initial, delta));
          assert.ok(formula <= agentInputTokens(steps + 1, initial, delta));
          assert.ok(formula >= 0);
          assert.ok(Number.isInteger(formula));
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Evaluation detection sensitivity', () => {
  it('200 cases are too narrow at p=0.90; 3600 cases tighten one-proportion CI below 1 point', () => {
    assert.ok(normalCiHalfWidth(0.9, 200) > 0.04);
    assert.ok(normalCiHalfWidth(0.9, 3600) < 0.01);
  });

  it('independent two-sample 2-point drop needs ~3758 cases for CI and ~7678 for 80% power', () => {
    const perGroupCi = twoProportionSampleSizePerGroup(0.9, 0.88, 0.02, 0, Z_95);
    const perGroupPowered = twoProportionSampleSizePerGroup(0.9, 0.88, 0.02, Z_80, Z_95);
    assert.ok(perGroupCi >= 1800 && perGroupCi <= 1900);
    assert.ok(perGroupCi * 2 >= 3600 && perGroupCi * 2 <= 3800);
    assert.ok(perGroupPowered >= 3800 && perGroupPowered <= 3900);
    assert.ok(perGroupPowered * 2 >= 7600 && perGroupPowered * 2 <= 7800);
    assert.ok(twoProportionCiHalfWidth(0.9, 0.88, 1800) > 0.02);
    assert.ok(twoProportionCiHalfWidth(0.9, 0.88, 1900) < 0.02);
  });

  it('paired golden-suite upgrade uses discordant pairs; 8% discordance needs ~1568 pairs', () => {
    const pairs = pairedProportionSampleSizePairs(0.08, 0.02);
    assert.equal(pairs, 1568);
    assert.ok(pairs * 4 < twoProportionSampleSizePerGroup(0.9, 0.88, 0.02, Z_80, Z_95) * 2);
    assert.throws(() => pairedProportionSampleSizePairs(0.0004, 0.02), RangeError);
  });
});
