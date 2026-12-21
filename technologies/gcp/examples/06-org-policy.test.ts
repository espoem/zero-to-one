import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveListConstraint } from './lib/01-org-policy.ts';

describe('Organization Policy List-Constraint Inheritance Engine', () => {
  it('List constraint inheritance: allowlist unions parent and explicit values', () => {
    const effective = effectiveListConstraint(
      ['europe-west1', 'europe-west3'],
      ['europe-west4', 'europe-west1'],
      true,
      'ALLOW',
    );

    assert.deepEqual(effective, ['europe-west1', 'europe-west3', 'europe-west4']);
  });

  it('List constraint inheritance: denylist subtracts explicit values from parent', () => {
    const effective = effectiveListConstraint(
      ['us-central1', 'us-east1', 'asia-east1'],
      ['us-central1', 'asia-east1'],
      true,
      'DENY',
    );

    assert.deepEqual(effective, ['us-east1']);
  });

  it('List constraint replacement: inheritFromParent false uses only explicit rules', () => {
    const effective = effectiveListConstraint(
      ['europe-west1', 'europe-west3'],
      ['us-central1'],
      false,
      'ALLOW',
    );

    assert.deepEqual(effective, ['us-central1']);
  });
});
