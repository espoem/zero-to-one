// Module 10: Collaborative IaC Operations: HCP Terraform, Atlantis, GitLab State, and Saved-Plan Pipelines
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generatePlanArtifact,
  verifyAndApplyPlan,
  triggerRun,
  resolveVariables,
} from './lib/terraform-ci.ts';

test('CI/CD pipeline model: cryptographic plan artifact verification between plan and apply', () => {
  const { fileBuffer, metadata } = generatePlanArtifact('c0ffee1234', 'prod-networking', [
    'aws_vpc.main: update',
  ]);

  // Valid artifact applies cleanly:
  assert.equal(verifyAndApplyPlan(fileBuffer, metadata), true);

  // Negative test: Tampered plan artifact is rejected before apply
  const tamperedBuffer = Buffer.from(fileBuffer.toString('utf-8').replace('update', 'destroy'));
  assert.throws(
    () => verifyAndApplyPlan(tamperedBuffer, metadata),
    /Integrity failure: Plan artifact was tampered with/,
  );
});

test('speculative plans in PR workflows do not acquire state locks', () => {
  const prRun = triggerRun('pull_request');
  assert.equal(prRun.isSpeculative, true);
  assert.equal(prRun.acquiresStateLock, false);
  assert.equal(prRun.canMutateState, false);

  const mainRun = triggerRun('merge_commit');
  assert.equal(mainRun.isSpeculative, false);
  assert.equal(mainRun.acquiresStateLock, true);
  assert.equal(mainRun.canMutateState, true);
});

test('HCP Terraform variable sets hierarchy: organization vs project vs workspace scope', () => {
  const hierarchy = {
    orgLevel: { AWS_DEFAULT_REGION: 'us-east-1', COST_CENTER: 'infra-shared' },
    projectLevel: { COST_CENTER: 'ecommerce-platform' },
    workspaceLevel: { AWS_DEFAULT_REGION: 'eu-west-1' },
  };

  const resolved = resolveVariables(hierarchy);
  // Workspace overrides org default:
  assert.equal(resolved.AWS_DEFAULT_REGION, 'eu-west-1');
  // Project overrides org default:
  assert.equal(resolved.COST_CENTER, 'ecommerce-platform');
});
