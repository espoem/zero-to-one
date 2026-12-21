import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allCrashPatterns,
  benOr,
  explore,
  floodSetAgrees,
  knowledgeDepth,
  view,
  waitAll,
  waitTwoMin,
} from './lib/01b-flp-bounds.ts';

export { benOr, explore, floodSetAgrees, knowledgeDepth };

describe('Module 01: common knowledge is unreachable over a lossy chain', () => {
  test('each delivered message buys exactly one more level of "everybody knows"', () => {
    const { depth } = knowledgeDepth(12);
    // World d (d >= 1) satisfies E^(d-1) phi but not E^d phi, away from the finite boundary.
    for (let d = 1; d <= 8; d++) assert.equal(depth[d], d - 1, `world ${d}`);
  });

  test('common knowledge holds in no world (the chain connects every world to d = 0)', () => {
    const { commonKnowledge } = knowledgeDepth(12);
    assert.deepEqual(commonKnowledge.filter(Boolean), []);
  });

  test('indistinguishability classes interleave: G1 groups {0,1},{2,3}; G2 groups {0},{1,2},{3,4}', () => {
    assert.equal(view(1, 0), view(1, 1));
    assert.notEqual(view(1, 1), view(1, 2));
    assert.equal(view(2, 1), view(2, 2));
    assert.notEqual(view(2, 0), view(2, 1));
  });
});

const allInputs = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => [m & 1, (m >> 1) & 1, (m >> 2) & 1]);

describe('Module 01: the FLP dilemma on two concrete protocols (exhaustive over delivery orders)', () => {
  test('wait-all is safe and valid but NOT live: one initial crash leaves survivors undecided', () => {
    for (const inputs of allInputs) {
      const noCrash = explore(waitAll, inputs, new Set());
      assert.equal(noCrash.disagreementReachable, false);
      assert.equal(noCrash.stuckReachable, false);
      assert.equal(noCrash.decisionValues.size, 1, `inputs ${inputs} is univalent without a crash`);
      for (const c of [0, 1, 2]) {
        const r = explore(waitAll, inputs, new Set([c]));
        assert.equal(
          r.stuckReachable,
          true,
          `inputs ${inputs} crash p${c}: survivors wait forever`,
        );
        assert.equal(r.disagreementReachable, false);
      }
    }
  });

  test('wait-two-min is live under one crash but NOT safe: a schedule makes correct processes disagree', () => {
    const r = explore(waitTwoMin, [0, 1, 1], new Set());
    assert.equal(r.disagreementReachable, true);
    for (const inputs of allInputs) {
      for (const c of [0, 1, 2]) {
        assert.equal(
          explore(waitTwoMin, inputs, new Set([c])).stuckReachable,
          false,
          'always terminates with 2 live',
        );
      }
    }
  });

  test('(0,1,1) is bivalent under wait-two-min while (0,0,0) and (1,1,1) are univalent (validity)', () => {
    assert.deepEqual([...explore(waitTwoMin, [0, 1, 1], new Set()).decisionValues].sort(), [0, 1]);
    assert.deepEqual([...explore(waitTwoMin, [0, 0, 0], new Set()).decisionValues], [0]);
    assert.deepEqual([...explore(waitTwoMin, [1, 1, 1], new Set()).decisionValues], [1]);
  });
});

import type { Crash } from './lib/01b-flp-bounds.ts';

describe('Module 01: f + 1 rounds are necessary and sufficient for synchronous crash consensus (flood-set)', () => {
  const vectors = (n: number) =>
    [...Array(1 << n).keys()].map((m) => [...Array(n).keys()].map((i) => (m >> i) & 1));

  test('f = 1, n = 4: one round admits a disagreeing crash pattern, two rounds never do', () => {
    const pats1 = allCrashPatterns(4, 1, 1);
    const bad1 = pats1.some((c) => vectors(4).some((v) => !floodSetAgrees(v, 1, c)));
    assert.equal(bad1, true);
    const pats2 = allCrashPatterns(4, 1, 2);
    assert.equal(
      pats2.every((c) => vectors(4).every((v) => floodSetAgrees(v, 2, c))),
      true,
    );
  });

  test('f = 2, n = 4: two rounds fail (chain of partial crashes), three rounds hold', () => {
    const chain: Crash[] = [
      { proc: 0, round: 1, reaches: 0b0010 }, // p0 crashes telling only p1
      { proc: 1, round: 2, reaches: 0b0100 }, // p1 crashes telling only p2
    ];
    assert.equal(floodSetAgrees([0, 1, 1, 1], 2, chain), false);
    assert.equal(floodSetAgrees([0, 1, 1, 1], 3, chain), true);
    const pats = allCrashPatterns(4, 2, 3);
    assert.equal(
      pats.every((c) => vectors(4).every((v) => floodSetAgrees(v, 3, c))),
      true,
    );
  });
});

describe('Module 01: Ben-Or randomized consensus terminates with agreement and validity (n = 5, f = 2)', () => {
  test('agreement and termination across 300 seeds with split inputs and two crashed processes', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = benOr([0, 1, 0, 1, 1], 2, new Set([3, 4]), seed);
      assert.equal(r.decisions.size, 3, `seed ${seed} should decide on every live process`);
      assert.equal(new Set(r.decisions.values()).size, 1, `seed ${seed} agreement`);
    }
  });

  test('validity: unanimous input v can only decide v, in a single round', () => {
    for (let seed = 1; seed <= 50; seed++) {
      for (const v of [0, 1]) {
        const r = benOr([v, v, v, v, v], 2, new Set(), seed);
        assert.deepEqual([...new Set(r.decisions.values())], [v]);
        assert.equal(r.rounds, 1);
      }
    }
  });

  test('split inputs need more than one round for at least some seeds (randomness is doing the work)', () => {
    const rounds = Array.from(
      { length: 200 },
      (_, i) => benOr([0, 1, 0, 1, 1], 2, new Set(), i + 1).rounds,
    );
    assert.ok(Math.max(...rounds) > 1);
  });
});
