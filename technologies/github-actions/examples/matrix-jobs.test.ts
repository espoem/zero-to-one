import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { matrixJobs, type Job } from './lib/matrix-jobs.ts';

const axes = { os: ['linux', 'windows'], node: [24, 26] };

test('without rules, the number of jobs is the product of the axes', () => {
  const sizes = fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 });
  fc.assert(
    fc.property(sizes, (list) => {
      const generated = Object.fromEntries(
        list.map((size, axis) => [`a${axis}`, Array.from({ length: size }, (_, i) => i)]),
      );
      const jobs = matrixJobs({ axes: generated });
      const product = list.reduce((left, right) => left * right, 1);
      assert.equal(new Set(jobs.map((job) => JSON.stringify(job))).size, product);
      assert.equal(jobs.length, product);
    }),
  );
});

test('an include never changes a value of an axis in an existing job', () => {
  const entry = fc.record(
    {
      os: fc.constantFrom('linux', 'windows', 'mac'),
      node: fc.constantFrom(24, 26, 27),
      extra: fc.constantFrom('x', 'y'),
    },
    { requiredKeys: [] },
  );
  fc.assert(
    fc.property(fc.array(entry, { maxLength: 5 }), (include) => {
      const jobs = matrixJobs({ axes, include });
      assert.deepEqual(
        jobs.slice(0, 4).map(({ os, node }) => ({ os, node })),
        matrixJobs({ axes }),
      );
      assert.ok(jobs.length <= 4 + include.length);
    }),
  );
});

test('an exclude needs only a part of the axes', () => {
  assert.deepEqual(matrixJobs({ axes, exclude: [{ os: 'windows' }] }), [
    { os: 'linux', node: 24 },
    { os: 'linux', node: 26 },
  ]);
});

test('an include that fits extends a job, and one that fits nowhere adds a job', () => {
  const include: Job[] = [
    { os: 'windows', node: 26, npm: 12 },
    { os: 'windows', node: 27 },
  ];
  const jobs = matrixJobs({ axes, include });
  assert.equal(jobs.length, 5);
  assert.deepEqual(jobs[3], { os: 'windows', node: 26, npm: 12 });
  assert.deepEqual(jobs[4], { os: 'windows', node: 27 });
});

test('an include does not extend a job that another include added', () => {
  const include: Job[] = [{ os: 'mac' }, { os: 'mac', node: 26 }];
  assert.deepEqual(matrixJobs({ axes, include }).slice(4), include);
});

test('an include can bring back an excluded job', () => {
  const back = { os: 'windows', node: 26 };
  const jobs = matrixJobs({ axes, exclude: [{ os: 'windows' }], include: [back] });
  assert.deepEqual(jobs.at(-1), back);
});

test('a matrix with only an include has one job for each entry', () => {
  const include = [{ site: 'eu' }, { site: 'us' }];
  assert.deepEqual(matrixJobs({ include }), include);
});

test('the example of the GitHub documentation gives its six documented jobs', () => {
  const jobs = matrixJobs({
    axes: { fruit: ['apple', 'pear'], animal: ['cat', 'dog'] },
    include: [
      { color: 'green' },
      { color: 'pink', animal: 'cat' },
      { fruit: 'apple', shape: 'circle' },
      { fruit: 'banana' },
      { fruit: 'banana', animal: 'cat' },
    ],
  });
  assert.deepEqual(jobs, [
    { fruit: 'apple', animal: 'cat', color: 'pink', shape: 'circle' },
    { fruit: 'apple', animal: 'dog', color: 'green', shape: 'circle' },
    { fruit: 'pear', animal: 'cat', color: 'pink' },
    { fruit: 'pear', animal: 'dog', color: 'green' },
    { fruit: 'banana' },
    { fruit: 'banana', animal: 'cat' },
  ]);
});
