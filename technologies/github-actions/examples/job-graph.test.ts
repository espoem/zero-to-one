import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runJobs, type Result } from './lib/job-graph.ts';

const allGreen = (needs: readonly Result[]): Result =>
  needs.every((result) => result === 'success') ? 'success' : 'failure';

test('a failed job skips all jobs behind it', () => {
  const results = runJobs({
    lint: { ends: 'failure' },
    build: { needs: ['lint'] },
    deploy: { needs: ['build'] },
  });
  assert.deepEqual(results, { lint: 'failure', build: 'skipped', deploy: 'skipped' });
});

test('a job behind a skipped job is skipped as well', () => {
  const results = runJobs({
    docs: { if: 'never' },
    build: { needs: ['docs'] },
    deploy: { needs: ['build'] },
  });
  assert.equal(results['deploy'], 'skipped');
});

test('a gate without always is skipped when a test fails, and does not report the failure', () => {
  const jobs = { test: { ends: 'failure' as const }, gate: { needs: ['test'], ends: allGreen } };
  assert.equal(runJobs(jobs)['gate'], 'skipped');
  assert.equal(runJobs({ ...jobs, gate: { ...jobs.gate, if: 'always' } })['gate'], 'failure');
});

test('failure() also sees a job that failed further back', () => {
  const results = runJobs({
    lint: { ends: 'failure' },
    build: { needs: ['lint'] },
    report: { needs: ['build'], if: 'failure' },
  });
  assert.equal(results['report'], 'success');
});

test('a job stays skipped when a job further back was skipped, even if its direct need is green', () => {
  const jobs = {
    docs: { if: 'never' as const },
    build: { needs: ['docs'], if: 'always' as const },
    deploy: { needs: ['build'] },
  };
  assert.deepEqual(runJobs(jobs), { docs: 'skipped', build: 'success', deploy: 'skipped' });
});
