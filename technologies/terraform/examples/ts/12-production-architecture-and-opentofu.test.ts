// Module 12: Production State Architecture, Blast Radius, BSL Licensing, OpenTofu 1.13 Parity, and Version History
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type StateV4, computeBlastRadius, evaluatePreventDestroy } from './lib/terraform-model.ts';
import {
  encryptOpenTofuState,
  decryptOpenTofuState,
  readStateWithTerraformBinary,
} from './lib/terraform-crypto.ts';

test('blast radius comparison: monolithic state vs segmented per-environment state', () => {
  // Segment the same 500 resources across independently locked state files.
  const partitions = [
    { name: 'prod-network', resourceCount: 40 },
    { name: 'prod-database', resourceCount: 30 },
    { name: 'prod-k8s-apps', resourceCount: 150 },
    { name: 'dev-network', resourceCount: 40 },
    { name: 'dev-data', resourceCount: 80 },
    { name: 'dev-k8s-apps', resourceCount: 120 },
    { name: 'shared-observability', resourceCount: 40 },
  ];

  const report = computeBlastRadius(partitions);
  assert.equal(report.totalResourceCount, 500);
  assert.equal(report.monolithic.failureBlastRadiusPercent, 100);

  for (const part of report.segmented) {
    assert.ok(
      part.failureBlastRadiusPercent < report.monolithic.failureBlastRadiusPercent,
      'Segmented state blast radius must be strictly smaller than monolith',
    );
    assert.ok(
      Math.abs(part.failureBlastRadiusPercent - (part.resourceCount / 500) * 100) < 1e-9,
      'Each segment percentage equals its share of total resources',
    );
  }
  const segmentedTotal = report.segmented.reduce(
    (sum, part) => sum + part.failureBlastRadiusPercent,
    0,
  );
  assert.ok(Math.abs(segmentedTotal - 100) < 1e-9, 'Segmented blast radiuses partition 100%');
});

test('OpenTofu 1.13 native state encryption with AES-256-GCM and PBKDF2', () => {
  const sampleState: StateV4 = {
    format_version: '1.0',
    terraform_version: '1.17.0',
    serial: 1,
    lineage: 'tofu-lineage-secure',
    resources: [
      {
        mode: 'managed',
        type: 'aws_db_instance',
        name: 'secure_db',
        provider: 'provider.aws',
        instances: [
          {
            schema_version: 1,
            attributes: {
              id: 'db-production-01',
              password: 'SuperSecretDbPassword123!',
            },
          },
        ],
      },
    ],
  };

  const rawJson = JSON.stringify(sampleState);
  const passphrase = 'MyProductionTofuKeyPassphrase!2026';

  // Encrypt state
  const encryptedEnvelope = encryptOpenTofuState(rawJson, passphrase);

  assert.equal(encryptedEnvelope.format, 'opentofu.state.encrypted.v1');
  assert.equal(encryptedEnvelope.cipher, 'aes-256-gcm');
  assert.equal(encryptedEnvelope.key_provider, 'pbkdf2');
  assert.equal(encryptedEnvelope.ciphertext.includes('SuperSecretDbPassword123!'), false);

  // Decrypt with valid passphrase
  const decryptedJson = decryptOpenTofuState(encryptedEnvelope, passphrase);
  const parsedState = JSON.parse(decryptedJson) as StateV4;

  assert.deepEqual(parsedState, sampleState);
  assert.equal(
    parsedState.resources[0]?.instances[0]?.attributes['password'],
    'SuperSecretDbPassword123!',
  );

  // Negative test: Decrypting with wrong passphrase fails authentication (GCM auth tag check)
  assert.throws(
    () => decryptOpenTofuState(encryptedEnvelope, 'WrongPassphrase!'),
    /unsupported state or unable to authenticate data/i,
  );
});

test('OpenTofu dynamic prevent_destroy evaluation vs Terraform static constraint', () => {
  // In standard Terraform <= 1.16, lifecycle { prevent_destroy = ... } MUST be a literal boolean.
  // In OpenTofu, dynamic expressions are supported!
  const dynamicExpr = {
    isLiteral: false,
    evaluatesTo: (env: string) => env === 'production',
  };

  // OpenTofu dynamically evaluates expression:
  const tofuProdResult = evaluatePreventDestroy('opentofu', dynamicExpr, 'production');
  assert.equal(tofuProdResult, true);

  const tofuDevResult = evaluatePreventDestroy('opentofu', dynamicExpr, 'development');
  assert.equal(tofuDevResult, false);

  // Negative test: Standard Terraform rejects dynamic expressions at parse time
  assert.throws(
    () => evaluatePreventDestroy('terraform_legacy', dynamicExpr, 'production'),
    /lifecycle.prevent_destroy must be a literal boolean/,
  );
});

test('production gotcha: state divergence when mixing Terraform >= 1.6 and OpenTofu', () => {
  // Scenario:
  // OpenTofu creates an encrypted state file.
  // Standard Terraform binary is invoked on the same backend state file.
  const encryptedEnvelope = encryptOpenTofuState('{"format_version": "1.0"}', 'test-key');
  const envelopeJson = JSON.stringify(encryptedEnvelope);

  // Terraform rejects OpenTofu encrypted state!
  assert.throws(
    () => readStateWithTerraformBinary(envelopeJson),
    /state file is encrypted with OpenTofu/,
  );
});
