import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type RagDoc,
  type RagOptions,
  correctiveRagAnswer,
  type HistoryMessage,
  compactToolPairs,
  toolHistoryIsValid,
  type ToolBatchCall,
  type ToolBatchResult,
  type ToolOutcome,
  toolBatchResults,
  runSequentialToolBatch,
  type GoldenCaseResult,
  passRateByStratum,
  failingStrata,
  srmChiSquare,
  SRM_CRITICAL_001,
  runEvaluatorOptimizer,
  ILLUSTRATIVE_CALL_ESTIMATES,
  blendedModelCost,
  cascadingBlendedCost,
  agentInputTokens,
  agentInputTokensLoop,
  Z_95,
  Z_80,
  normalCiHalfWidth,
  twoProportionSampleSizePerGroup,
  pairedProportionSampleSizePairs,
  twoProportionCiHalfWidth,
} from './lib/06-production-patterns.ts';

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

describe('Parallel tool-call batch', () => {
  const calls: ToolBatchCall[] = [
    { id: 'a', name: 'write_file' },
    { id: 'b', name: 'run_tests' },
    { id: 'c', name: 'deploy' },
  ];
  const asHistory = (results: ToolBatchResult[]): HistoryMessage[] => [
    { role: 'assistant', blocks: calls.map(({ id }) => ({ type: 'tool_use', id })) },
    {
      role: 'user',
      blocks: results.map(({ toolUseId }) => ({ type: 'tool_result', toolUseId })),
    },
  ];

  it('pairs results by id when parallel calls finish out of order', () => {
    const finished = new Map<string, ToolOutcome>([
      ['c', { ok: true, content: 'third' }],
      ['a', { ok: true, content: 'first' }],
      ['b', { ok: false, error: 'timeout' }],
    ]);
    const results = toolBatchResults(calls, finished);
    assert.deepEqual(
      results.map(({ toolUseId, content, isError }) => [toolUseId, content, isError]),
      [
        ['a', 'first', false],
        ['b', 'timeout', true],
        ['c', 'third', false],
      ],
    );
    assert.equal(toolHistoryIsValid(asHistory(results)), true);
  });

  it('answers every call when a sequential batch stops at the first failure', () => {
    const executed: string[] = [];
    const results = runSequentialToolBatch(calls, ({ id }) => {
      executed.push(id);
      return id === 'b' ? { ok: false, error: '2 tests failed' } : { ok: true, content: 'done' };
    });
    assert.deepEqual(executed, ['a', 'b']);
    assert.deepEqual(
      results.map(({ isError }) => isError),
      [false, true, true],
    );
    assert.match(results[2]?.content ?? '', /^Not executed/);
    assert.equal(toolHistoryIsValid(asHistory(results)), true);
    // Counterexample: a skipped call without a result leaves an unpaired tool_use.
    assert.equal(toolHistoryIsValid(asHistory(results.slice(0, 2))), false);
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

describe('Golden set strata', () => {
  const run = (common: number, unanswerable: number): GoldenCaseResult[] => [
    ...Array.from({ length: 90 }, (_, i) => ({ stratum: 'common', passed: i < common })),
    ...Array.from({ length: 10 }, (_, i) => ({
      stratum: 'unanswerable',
      passed: i < unanswerable,
    })),
  ];
  const minimums = { common: 0.85, unanswerable: 0.8 };
  const total = (results: GoldenCaseResult[]) =>
    results.filter(({ passed }) => passed).length / results.length;

  it('a rising total can hide a failing unanswerable stratum', () => {
    const before = run(80, 9);
    const after = run(88, 3);
    assert.equal(total(before), 0.89);
    assert.equal(total(after), 0.91);
    assert.equal(passRateByStratum(before).get('unanswerable'), 0.9);
    assert.equal(passRateByStratum(after).get('unanswerable'), 0.3);
    assert.deepEqual(failingStrata(after, minimums), ['unanswerable']);
  });

  it('a required stratum without cases fails the gate', () => {
    const onlyCommon = run(90, 0).filter(({ stratum }) => stratum === 'common');
    assert.deepEqual(failingStrata(onlyCommon, minimums), ['unanswerable']);
  });
});

describe('Sample ratio mismatch', () => {
  it('a 50.2/49.8 split of 1.6 million users is a sample ratio mismatch', () => {
    const statistic = srmChiSquare(821_588, 815_482);
    assert.ok(Math.abs(statistic - 22.77) < 0.01);
    assert.ok(statistic > SRM_CRITICAL_001);
  });

  it('the same shares in a small experiment are not a mismatch', () => {
    assert.ok(srmChiSquare(502, 498) < SRM_CRITICAL_001);
  });

  it('a planned 90/10 split is compared with 90/10 and not with 50/50', () => {
    assert.ok(srmChiSquare(9_010, 990, 0.9) < SRM_CRITICAL_001);
    assert.ok(srmChiSquare(9_010, 990) > SRM_CRITICAL_001);
    assert.throws(() => srmChiSquare(1, 1, 1), RangeError);
    assert.throws(() => srmChiSquare(-1, 5), RangeError);
    assert.throws(() => srmChiSquare(Number.NaN, 5), RangeError);
  });
});

describe('Failures inside the checks', () => {
  it('an exception in a tool still gives one result for each call', () => {
    const calls = ['a', 'b', 'c'].map((id) => ({ id })) as ToolBatchCall[];
    const results = runSequentialToolBatch(calls, ({ id }) => {
      if (id === 'b') throw new Error('connection lost');
      return { ok: true, content: id };
    });
    assert.deepEqual(
      results.map(({ toolUseId, isError }) => [toolUseId, isError]),
      [
        ['a', false],
        ['b', true],
        ['c', true],
      ],
    );
    assert.equal(results[1]!.content, 'connection lost');
  });

  it('an invalid minimum is refused and does not let the stratum pass', () => {
    const failed = [{ stratum: 'refunds', passed: false }];
    assert.throws(() => failingStrata(failed, { refunds: Number.NaN }), RangeError);
  });
});
