import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  expectedReward,
  greedyAction,
  policyGradient,
  qLearning,
  tdTarget,
  valueIteration,
  type DecisionProcess,
  type QTable,
} from './lib/02-tabular-q-learning.ts';

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const LEFT = 0;
const RIGHT = 1;

/** Five cells. The left exit pays 1 after one step, the right exit pays 10 after four. */
const corridor: DecisionProcess = {
  gamma: 0.9,
  transitions: Array.from({ length: 5 }, (_, cell) => [
    { next: cell - 1, reward: cell === 1 ? 1 : 0, terminal: cell <= 1 },
    { next: cell + 1, reward: cell === 4 ? 10 : 0, terminal: cell === 4 },
  ]),
};

const learn = { start: 1, episodes: 3000, maxSteps: 100, alpha: 0.5, epsilon: 1 };

function largestError(actual: QTable, expected: QTable): number {
  return Math.max(...actual.flatMap((row, s) => row.map((v, a) => Math.abs(v - expected[s]![a]!))));
}

const processes = fc.integer({ min: 2, max: 5 }).chain((states) =>
  fc.record({
    gamma: fc.double({ min: 0, max: 0.8, noNaN: true }),
    transitions: fc.array(
      fc.array(
        fc.record({
          next: fc.integer({ min: 0, max: states - 1 }),
          reward: fc.integer({ min: -5, max: 5 }),
          terminal: fc.boolean(),
        }),
        { minLength: 2, maxLength: 2 },
      ),
      { minLength: states, maxLength: states },
    ),
  }),
);

describe('Tabular Q-learning', () => {
  it('learns the values of the best policy while it acts at random', () => {
    const q = qLearning(corridor, { ...learn, random: seededRandom(7) });
    const optimal = valueIteration(corridor);
    for (const cell of [1, 2, 3, 4]) {
      assert.equal(greedyAction(q, cell), RIGHT);
      assert.ok(Math.abs(q[cell]![RIGHT]! - optimal[cell]![RIGHT]!) < 1e-6);
    }
    assert.ok(Math.abs(optimal[1]![RIGHT]! - 10 * 0.9 ** 3) < 1e-9);
  });

  it('never finds the larger reward when it does not explore', () => {
    const q = qLearning(corridor, { ...learn, epsilon: 0, random: seededRandom(7) });
    assert.equal(greedyAction(q, 1), LEFT);
    assert.equal(q[1]![RIGHT], 0);
  });

  it('keeps every value within the bound given by the largest reward', () => {
    fc.assert(
      fc.property(processes, fc.integer(), (process, seed) => {
        const q = qLearning(process, {
          start: 0,
          episodes: 50,
          maxSteps: 20,
          alpha: 0.5,
          epsilon: 0.5,
          random: seededRandom(seed),
        });
        const bound = 5 / (1 - process.gamma) + 1e-9;
        assert.ok(q.flat().every((value) => Math.abs(value) <= bound));
      }),
      { numRuns: 100 },
    );
  });

  it('converges on random processes when each episode may start anywhere', () => {
    fc.assert(
      fc.property(processes, fc.integer(), (process, seed) => {
        const random = seededRandom(seed);
        const states = process.transitions.length;
        // An extra state leads to each real state, so that every pair is visited often.
        const entry = Array.from({ length: states }, (_, next) => ({
          next,
          reward: 0,
          terminal: false,
        }));
        const open = { ...process, transitions: [...process.transitions, entry] };
        const options = { episodes: 3000, maxSteps: 4, alpha: 1, epsilon: 1, random };
        const q = qLearning(open, { ...options, start: states });
        assert.ok(largestError(q, valueIteration(open)) < 1e-6);
      }),
      { numRuns: 30 },
    );
  });

  it('separates the end of the task from a step limit in the target', () => {
    const q = [
      [0, 0],
      [4, 6],
    ];
    assert.equal(tdTarget(q, { next: 1, reward: 1, terminal: true }, 0.5), 1);
    assert.equal(tdTarget(q, { next: 1, reward: 1, terminal: false }, 0.5), 4);
  });

  it('rejects a step size, an exploration rate and a discount outside their ranges', () => {
    const options = { ...learn, random: seededRandom(1) };
    assert.throws(() => qLearning(corridor, { ...options, alpha: 0 }), RangeError);
    assert.throws(() => qLearning(corridor, { ...options, epsilon: 1.1 }), RangeError);
    assert.throws(() => qLearning({ ...corridor, gamma: 1 }, options), RangeError);
  });
});

describe('Policy gradient of a one-step task', () => {
  const numbers = fc.array(fc.double({ min: -3, max: 3, noNaN: true }), {
    minLength: 3,
    maxLength: 3,
  });

  it('matches the numerical derivative of the expected reward', () => {
    fc.assert(
      fc.property(numbers, numbers, (logits, rewards) => {
        const h = 1e-5;
        policyGradient(logits, rewards).forEach((slope, i) => {
          const moved = (by: number): number =>
            expectedReward(
              logits.map((logit, j) => (i === j ? logit + by : logit)),
              rewards,
            );
          assert.ok(Math.abs(slope - (moved(h) - moved(-h)) / (2 * h)) < 1e-6);
        });
      }),
    );
  });

  it('does not change in expectation when a baseline is subtracted', () => {
    fc.assert(
      fc.property(numbers, numbers, fc.integer({ min: -9, max: 9 }), (logits, rewards, b) => {
        const plain = policyGradient(logits, rewards);
        policyGradient(logits, rewards, b).forEach((slope, i) => {
          assert.ok(Math.abs(slope - plain[i]!) < 1e-9);
        });
      }),
    );
  });
});
