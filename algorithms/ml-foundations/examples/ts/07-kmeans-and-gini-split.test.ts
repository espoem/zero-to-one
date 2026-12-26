import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  bestGiniSplit,
  gini,
  kMeans,
  squaredDistance,
  type Point,
} from './lib/07-kmeans-and-gini-split.ts';

const coordinate = fc.integer({ min: -20, max: 20 });
const pointSet = fc.array(fc.tuple(coordinate, coordinate), { minLength: 3, maxLength: 20 });
const labelledRows = fc.array(
  fc.record({ row: fc.tuple(coordinate, coordinate), label: fc.integer({ min: 0, max: 2 }) }),
  { minLength: 1, maxLength: 15 },
);

function weightedGini(groups: readonly (readonly number[])[]): number {
  const total = groups.flat().length;
  return groups.reduce((sum, group) => {
    const counts = [0, 1, 2].map((label) => group.filter((l) => l === label).length);
    return sum + (group.length / total) * gini(counts);
  }, 0);
}

/** Tries each observed value as a threshold and counts the classes from scratch. */
function lowestImpurityByBruteForce(rows: readonly Point[], labels: readonly number[]): number {
  let lowest = Infinity;
  for (const feature of [0, 1]) {
    for (const row of rows) {
      const left = labels.filter((_, i) => rows[i]![feature]! <= row[feature]!);
      const right = labels.filter((_, i) => rows[i]![feature]! > row[feature]!);
      if (right.length > 0) lowest = Math.min(lowest, weightedGini([left, right]));
    }
  }
  return lowest;
}

describe('k-means', () => {
  it('never increases the inertia and ends with every point at its nearest center', () => {
    fc.assert(
      fc.property(pointSet, (points) => {
        const { centers, labels, inertias } = kMeans(points, points.slice(0, 3));
        inertias.slice(1).forEach((value, i) => assert.ok(value <= inertias[i]! + 1e-9));
        points.forEach((point, i) => {
          const own = squaredDistance(point, centers[labels[i]!]!);
          assert.ok(centers.every((center) => own <= squaredDistance(point, center)));
        });
      }),
    );
  });

  it('stops in a worse local minimum when two start centers share one group', () => {
    const points = [
      [0, 0],
      [0, 2],
      [10, 0],
      [10, 2],
    ];
    const good = kMeans(points, [points[0]!, points[2]!]);
    const bad = kMeans(points, [points[0]!, points[1]!]);
    assert.equal(good.inertias.at(-1), 4);
    assert.equal(bad.inertias.at(-1), 100);
  });

  it('groups by the feature with the largest numbers when the features are not scaled', () => {
    const people = [
      [20, 30_000],
      [21, 60_000],
      [70, 31_000],
      [71, 61_000],
    ];
    const start = [people[0]!, people[3]!];
    const scaled = people.map(([age, income]) => [age! / 10, income! / 100_000]);
    assert.deepEqual(kMeans(people, start).labels, [0, 1, 0, 1]);
    assert.deepEqual(kMeans(scaled, [scaled[0]!, scaled[3]!]).labels, [0, 0, 1, 1]);
  });
});

describe('Gini split', () => {
  it('finds the same impurity as a search over all thresholds', () => {
    fc.assert(
      fc.property(labelledRows, (samples) => {
        const rows = samples.map(({ row }) => row);
        const labels = samples.map(({ label }) => label);
        const split = bestGiniSplit(rows, labels, 3);
        const expected = lowestImpurityByBruteForce(rows, labels);
        if (split === undefined) assert.equal(expected, Infinity);
        else assert.ok(Math.abs(split.impurity - expected) < 1e-12);
      }),
    );
  });

  it('finds no useful first split for XOR, although two levels separate it', () => {
    const rows = [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ];
    const labels = [0, 1, 1, 0];
    assert.equal(bestGiniSplit(rows, labels, 2)?.impurity, gini([2, 2]));
    assert.equal(bestGiniSplit(rows.slice(0, 2), labels.slice(0, 2), 2)?.impurity, 0);
    assert.equal(bestGiniSplit(rows.slice(2), labels.slice(2), 2)?.impurity, 0);
  });
});
