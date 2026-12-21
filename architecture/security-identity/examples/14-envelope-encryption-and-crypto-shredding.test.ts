import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  MockKMS,
  computeHybridSharedSecret,
  decryptWithEnvelope,
  encryptWithEnvelope,
} from './lib/14-envelope.ts';

/**
 * Module 14: Expert Security Architecture & Capstone System Design
 * Demonstrates Envelope Encryption, GDPR Crypto-Shredding (Cryptographic Erasure),
 * and Hybrid Post-Quantum Key Exchange (RFC 10024 simulation).
 */

describe('Module 14: Expert Architecture, Envelope Encryption & Crypto-Shredding', () => {
  it('executes Envelope Encryption and successfully decrypts data using KMS-wrapped DEK', () => {
    const kms = new MockKMS();
    const userKekId = 'user_kek_alice_999';
    kms.createKEK(userKekId);

    const secretMedicalRecord = Buffer.from('PATIENT_DIAGNOSIS_DATA: SENSITIVE_HEALTH_RECORD_2026');

    const envelope = encryptWithEnvelope(kms, userKekId, secretMedicalRecord);
    assert.equal(envelope.wrappedDEK.length, 32);

    const decrypted = decryptWithEnvelope(kms, userKekId, envelope);
    assert.deepEqual(decrypted, secretMedicalRecord);
  });

  it('demonstrates GDPR Crypto-Shredding: deleting the KMS KEK permanently renders immutable data unrecoverable', () => {
    const kms = new MockKMS();
    const userKekId = 'user_kek_bob_404';
    kms.createKEK(userKekId);

    const personalData = Buffer.from(
      'USER_PERSONAL_PII: Bob Jones, SSN: 123-45-6789, Address: Berlin',
    );

    // Data is encrypted and stored in an immutable WORM S3 bucket / Kafka archive
    const envelope = encryptWithEnvelope(kms, userKekId, personalData);

    // Bob exercises GDPR Article 17 "Right to be Forgotten"
    // The application permanently destroys Bob's User KEK in KMS:
    const deleted = kms.deleteKEK(userKekId);
    assert.equal(deleted, true);

    // Any future decryption attempt of the immutable backup FAILS!
    assert.throws(
      () => decryptWithEnvelope(kms, userKekId, envelope),
      /KMS Master Key not found \(Key Destroyed\)/,
    );

    // The ciphertext in the backup is now mathematically equivalent to irreversible noise
  });

  it('proves Hybrid Post-Quantum Key Exchange combines classical and lattice secrets safely', () => {
    const classicalX25519Secret = crypto.randomBytes(32);
    const postQuantumMLKEMSecret = crypto.randomBytes(32);

    const hybridSecret = computeHybridSharedSecret(classicalX25519Secret, postQuantumMLKEMSecret);
    assert.equal(hybridSecret.length, 32);

    // If either secret changes, the hybrid secret changes completely
    const alteredHybridSecret = computeHybridSharedSecret(
      crypto.randomBytes(32),
      postQuantumMLKEMSecret,
    );
    assert.notDeepEqual(hybridSecret, alteredHybridSecret);

    // Replacing only the post-quantum secret must also change the hybrid key
    const alteredPostQuantumSecret = computeHybridSharedSecret(
      classicalX25519Secret,
      crypto.randomBytes(32),
    );
    assert.notDeepEqual(hybridSecret, alteredPostQuantumSecret);
  });
});
