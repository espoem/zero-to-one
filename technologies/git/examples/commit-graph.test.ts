import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { type CommitGraph, ancestors, bisect, mergeBases } from './lib/commit-graph.ts';

/** Commits c0, c1, ... where each one has up to two older parents. */
const graphs = fc
  .array(fc.tuple(fc.nat(), fc.nat(), fc.boolean()), { minLength: 1, maxLength: 12 })
  .map((choices): CommitGraph => {
    const entries = choices.map(([first, second, merge], index) => {
      if (index === 0) return ['c0', []] as const;
      const parents = new Set([`c${first % index}`, ...(merge ? [`c${second % index}`] : [])]);
      return [`c${index}`, [...parents]] as const;
    });
    return Object.fromEntries(entries);
  });

test('two branches that merged each other have two merge bases', () => {
  const graph = { o: [], a: ['o'], b: ['o'], x: ['a', 'b'], y: ['b', 'a'] };
  assert.deepEqual(mergeBases(graph, 'x', 'y'), ['a', 'b']);
  assert.deepEqual(mergeBases(graph, 'a', 'x'), ['a']);
});

test('property: merge bases are the common ancestors without a common descendant among them', () => {
  fc.assert(
    fc.property(graphs, fc.nat(), fc.nat(), (graph, i, j) => {
      const names = Object.keys(graph);
      const [left, right] = [names[i % names.length]!, names[j % names.length]!];
      const common = names.filter(
        (name) => ancestors(graph, left).has(name) && ancestors(graph, right).has(name),
      );
      const best = common.filter(
        (name) => !common.some((other) => other !== name && ancestors(graph, other).has(name)),
      );
      assert.deepEqual(mergeBases(graph, left, right), best.sort());
    }),
  );
});

test('bisect needs four tests for a line of 16 commits', () => {
  const graph = Object.fromEntries(
    Array.from({ length: 17 }, (_, index) => [`c${index}`, index === 0 ? [] : [`c${index - 1}`]]),
  );
  const isBad = (commit: string) => Number(commit.slice(1)) >= 11;
  assert.deepEqual(bisect(graph, 'c0', 'c16', isBad), { firstBad: 'c11', tests: 4 });
});

test('property: bisect finds the commit that introduced an error, also with merges', () => {
  fc.assert(
    fc.property(graphs, fc.nat(), (graph, pick) => {
      const names = Object.keys(graph);
      const bad = names.at(-1)!;
      const suspects = [...ancestors(graph, bad)].filter((name) => name !== 'c0');
      fc.pre(suspects.length > 0);
      const culprit = suspects[pick % suspects.length]!;
      const { firstBad, tests } = bisect(graph, 'c0', bad, (name) =>
        ancestors(graph, name).has(culprit),
      );
      assert.equal(firstBad, culprit);
      assert.ok(tests < suspects.length || suspects.length === 1);
    }),
  );
});
