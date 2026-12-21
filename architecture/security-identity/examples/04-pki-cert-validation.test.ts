import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { issueCert, matchSAN, validateSPIFFEID, verifyCert } from './lib/04-pki.ts';

/**
 * Module 04: Public Key Infrastructure, X.509 & Mutual TLS (mTLS)
 * Demonstrates RFC 5280 path validation, SAN hostname matching,
 * BasicConstraints checking, and SPIFFE workload identity extraction.
 */

describe('Module 04: X.509 Certification Path & Workload Identity', () => {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  // Key pairs
  const rootKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const intermediateKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const leafKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

  // Certificates
  const rootCert = issueCert(
    'CN=Root CA',
    'CN=Root CA',
    true,
    [],
    rootKeys.privateKey,
    rootKeys.publicKey,
    now - 100 * day,
    now + 1000 * day,
  );
  const intermediateCert = issueCert(
    'CN=Inter CA',
    'CN=Root CA',
    true,
    [],
    rootKeys.privateKey,
    intermediateKeys.publicKey,
    now - 50 * day,
    now + 500 * day,
  );
  const leafCert = issueCert(
    'CN=api.example.com',
    'CN=Inter CA',
    false,
    ['api.example.com', '*.internal.example.com'],
    intermediateKeys.privateKey,
    leafKeys.publicKey,
    now - 1 * day,
    now + 45 * day, // SC-081 compliant 45-day validity
    ['spiffe://cluster.local/ns/prod/sa/order-service'],
  );

  it('validates legitimate X.509 certificate chain successfully', () => {
    const interCheck = verifyCert(intermediateCert, rootCert, now);
    assert.equal(interCheck.valid, true);

    const leafCheck = verifyCert(leafCert, intermediateCert, now);
    assert.equal(leafCheck.valid, true);
  });

  it('rejects certificates issued by a non-CA (BasicConstraints cA: FALSE violation)', () => {
    const rogueKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    // Leaf attempts to act as a CA and issue another cert!
    const fraudulentCert = issueCert(
      'CN=fraud.com',
      'CN=api.example.com',
      false,
      ['fraud.com'],
      leafKeys.privateKey,
      rogueKeys.publicKey,
      now - 1 * day,
      now + 10 * day,
    );

    const result = verifyCert(fraudulentCert, leafCert, now);
    assert.equal(result.valid, false);
    assert.match(result.reason!, /cA: FALSE/);
  });

  it('rejects expired certificates (Temporal validity check)', () => {
    const expiredTime = now + 60 * day; // After leaf expiration (45 days)
    const result = verifyCert(leafCert, intermediateCert, expiredTime);
    assert.equal(result.valid, false);
    assert.match(result.reason!, /expired/);
  });

  it('correctly validates SAN hostnames and enforces single-label wildcard rules', () => {
    const sans = ['api.example.com', '*.internal.example.com'];

    assert.equal(matchSAN('api.example.com', sans), true);
    assert.equal(matchSAN('db.internal.example.com', sans), true);
    assert.equal(matchSAN('billing.internal.example.com', sans), true);

    // Single-label wildcard rejection: *.internal.example.com does NOT match deep.nested.internal.example.com
    assert.equal(matchSAN('deep.nested.internal.example.com', sans), false);
    assert.equal(matchSAN('evil.com', sans), false);
  });

  it('extracts and validates SPIFFE workload identity from SAN URI', () => {
    const spiffeURI = leafCert.sanURI![0];
    const validation = validateSPIFFEID(spiffeURI, 'cluster.local');
    assert.equal(validation.valid, true);
    assert.equal(validation.workloadPath, '/ns/prod/sa/order-service');

    // Foreign trust domain rejected
    const foreignValidation = validateSPIFFEID(spiffeURI, 'evil-cloud.com');
    assert.equal(foreignValidation.valid, false);
  });
});
