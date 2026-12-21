// Module 01: CI/CD Fundamentals, Trunk-Based Development, Pipeline-as-Code, and DORA Metrics
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  calculateDORAMetrics,
  validateTrunkBranchLifecycle,
  type DeploymentRecord,
} from './lib/gitlab-ci-model.ts';

test('DORA metrics: Elite tier engineering team achieves high frequency, short lead time, low CFR, and rapid recovery', () => {
  const now = Date.now();
  const deployments: DeploymentRecord[] = [];

  // Generate 60 deployments over 30 days (2 deploys/day)
  for (let i = 0; i < 60; i++) {
    const deployedAt = now - i * 12 * 3600 * 1000;
    const commitTimestamp = deployedAt - 2 * 3600 * 1000; // 2 hour lead time
    // 2 failed deployments out of 60 (3.3% CFR)
    const isFailure = i === 10 || i === 25;
    deployments.push({
      id: `deploy-${i}`,
      commitSha: `sha-${i}`,
      commitTimestamp,
      deployedAt,
      environment: 'production',
      status: isFailure ? 'failure' : 'success',
      failureResolvedAt: isFailure ? deployedAt + 30 * 60 * 1000 : undefined, // 30 min recovery
    });
  }

  const metrics = calculateDORAMetrics(deployments, 30);

  assert.equal(metrics.deploymentFrequency.rating, 'Elite');
  assert.equal(metrics.leadTimeForChanges.rating, 'Elite');
  assert.equal(metrics.changeFailureRate.rating, 'Elite');
  assert.equal(metrics.failedDeploymentRecoveryTime.rating, 'Elite');
  assert.equal(metrics.overallTier, 'Elite');

  assert.ok(metrics.deploymentFrequency.value >= 1.0);
  assert.ok(metrics.leadTimeForChanges.value <= 24.0);
  assert.ok(metrics.changeFailureRate.value <= 15.0);
  assert.ok(metrics.failedDeploymentRecoveryTime.value <= 1.0);
  assert.equal(metrics.deploymentReworkRate.value, 0);
  assert.equal(metrics.deploymentReworkRate.reworkCount, 0);
});

test('DORA metrics: Low tier team exhibits batch deployments, multi-week lead times, and high failure rates', () => {
  const now = Date.now();
  const deployments: DeploymentRecord[] = [];

  // 1 deployment every 60 days, 6 weeks lead time, 50% failure rate over 90 days
  for (let i = 0; i < 2; i++) {
    const deployedAt = now - i * 60 * 24 * 3600 * 1000;
    const commitTimestamp = deployedAt - 42 * 24 * 3600 * 1000; // 6 weeks lead time (> 720h)
    const isFailure = i === 0;
    deployments.push({
      id: `deploy-${i}`,
      commitSha: `sha-${i}`,
      commitTimestamp,
      deployedAt,
      environment: 'production',
      status: isFailure ? 'failure' : 'success',
      failureResolvedAt: isFailure ? deployedAt + 10 * 24 * 3600 * 1000 : undefined, // 10 days recovery
    });
  }

  const metrics = calculateDORAMetrics(deployments, 90);

  assert.equal(metrics.deploymentFrequency.rating, 'Low');
  assert.equal(metrics.leadTimeForChanges.rating, 'Low');
  assert.equal(metrics.overallTier, 'Low');
  assert.ok(metrics.changeFailureRate.value >= 45.0);
});

test('Trunk-based development branch lifecycle invariant: branches merge into trunk within 24 hours', () => {
  const trunkBranchRule = {
    maxBranchLifespanHours: 24,
    requireMergedToTrunk: true,
  };

  const sampleFeatureBranches = [
    { name: 'feat/auth-token-refresh', lifespanHours: 6, mergedToTrunk: true },
    { name: 'fix/nil-pointer-deref', lifespanHours: 2, mergedToTrunk: true },
    { name: 'feat/dora-calculator', lifespanHours: 14, mergedToTrunk: true },
  ];

  const report = validateTrunkBranchLifecycle(sampleFeatureBranches, trunkBranchRule);
  assert.equal(report.valid, true);
  assert.deepEqual(report.violations, []);

  // Negative cases: over-limit lifespan and unmerged branch are both rejected.
  const rejected = validateTrunkBranchLifecycle(
    [
      { name: 'feat/long-lived-release', lifespanHours: 72, mergedToTrunk: true },
      { name: 'feat/unmerged-spike', lifespanHours: 5, mergedToTrunk: false },
    ],
    trunkBranchRule,
  );
  assert.equal(rejected.valid, false);
  assert.equal(rejected.violations.length, 2);
  assert.match(rejected.violations[0]!, /exceeded the 24h trunk-based limit/);
  assert.match(rejected.violations[1]!, /not merged into trunk/);
});

test('property test: Lead Time for Changes is strictly non-negative and monotonic with commit duration', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 1000 }), // hours
      (leadHours) => {
        const now = Date.now();
        const commitTimestamp = now - leadHours * 3600 * 1000;
        const deploy: DeploymentRecord = {
          id: 'dep-1',
          commitSha: 'sha-abc',
          commitTimestamp,
          deployedAt: now,
          environment: 'production',
          status: 'success',
        };

        const metrics = calculateDORAMetrics([deploy], 30);
        assert.ok(metrics.leadTimeForChanges.value >= 0);
        assert.ok(Math.abs(metrics.leadTimeForChanges.value - leadHours) < 0.1);
      },
    ),
    { numRuns: 50 },
  );
});

test('negative test: unmitigated production failures without resolution timestamp flag visibility gap', () => {
  const now = Date.now();
  const deployments: DeploymentRecord[] = [
    {
      id: 'dep-unresolved',
      commitSha: 'sha-broken',
      commitTimestamp: now - 3600 * 1000,
      deployedAt: now,
      environment: 'production',
      status: 'failure',
      // failureResolvedAt omitted
    },
  ];

  const metrics = calculateDORAMetrics(deployments, 30);
  assert.equal(metrics.changeFailureRate.value, 100);
  assert.equal(metrics.failedDeploymentRecoveryTime.value, 0); // Cannot compute elapsed resolution
});

test('DORA deployment rework rate counts unplanned remediation deployments in the window', () => {
  const now = Date.now();
  const deployments: DeploymentRecord[] = [
    {
      id: 'd1',
      commitSha: 's1',
      commitTimestamp: now - 4 * 3600 * 1000,
      deployedAt: now - 2 * 3600 * 1000,
      environment: 'production',
      status: 'success',
    },
    {
      id: 'd2',
      commitSha: 's2',
      commitTimestamp: now - 2 * 3600 * 1000,
      deployedAt: now - 1 * 3600 * 1000,
      environment: 'production',
      status: 'success',
      unplannedRework: true,
    },
    {
      id: 'd3',
      commitSha: 's3',
      commitTimestamp: now - 1 * 3600 * 1000,
      deployedAt: now - 30 * 60 * 1000,
      environment: 'production',
      status: 'success',
      unplannedRework: true,
    },
    {
      id: 'd4',
      commitSha: 's4',
      commitTimestamp: now - 3 * 3600 * 1000,
      deployedAt: now - 60 * 1000,
      environment: 'staging',
      status: 'success',
      unplannedRework: true,
    },
  ];
  const metrics = calculateDORAMetrics(deployments, 30);
  assert.equal(metrics.deploymentReworkRate.reworkCount, 2);
  assert.ok(Math.abs(metrics.deploymentReworkRate.value - 66.6666667) < 0.001);
});

test('DORA lead time segmentation: pooled median hides a slow human-feature cohort', () => {
  const now = Date.now();
  const makeDeploy = (
    id: string,
    leadHours: number,
    deployedHoursAgo: number,
  ): DeploymentRecord => ({
    id,
    commitSha: `sha-${id}`,
    commitTimestamp: now - (deployedHoursAgo + leadHours) * 3600 * 1000,
    deployedAt: now - deployedHoursAgo * 3600 * 1000,
    environment: 'production',
    status: 'success',
  });

  const botDeploys = Array.from({ length: 9 }, (_, i) => makeDeploy(`bot-${i}`, 1, i + 1));
  const humanDeploys = Array.from({ length: 3 }, (_, i) => makeDeploy(`human-${i}`, 200, i + 20));

  const pooled = calculateDORAMetrics([...botDeploys, ...humanDeploys], 30);
  const humanOnly = calculateDORAMetrics(humanDeploys, 30);

  assert.equal(pooled.leadTimeForChanges.value, 1);
  assert.equal(humanOnly.leadTimeForChanges.value, 200);
  assert.ok(humanOnly.leadTimeForChanges.value > pooled.leadTimeForChanges.value * 10);
});
