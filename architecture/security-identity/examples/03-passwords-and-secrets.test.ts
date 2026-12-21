import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fc from 'fast-check';
import {
  KAnonymityBreachedDB,
  checkPasswordBreached,
  hashPassword,
  simulatedBcryptTruncationHash,
  verifyPassword,
} from './lib/03-passwords.ts';

/**
 * Module 03: Passwords, Credential Defense & Secrets at Rest
 * Demonstrates Argon2id hashing, KMS Pepper integration, the bcrypt 72-byte truncation flaw,
 * and k-Anonymity breached password search.
 */

describe('Module 03: Passwords, Peppering & k-Anonymity', () => {
  const salt = crypto.randomBytes(16);
  const pepper = crypto.randomBytes(32);
  const password = 'correct horse battery staple 2026';

  it('hashes and verifies password using native Argon2id (RFC 9106)', () => {
    const hash = hashPassword(password, salt, pepper);
    assert.equal(hash.length, 32);

    // Correct password and pepper verifies true
    const valid = verifyPassword(password, salt, hash, pepper);
    assert.equal(valid, true);

    // Wrong password fails
    const invalidPass = verifyPassword('wrong password', salt, hash, pepper);
    assert.equal(invalidPass, false);

    // Wrong pepper fails (protects against database dumps)
    const wrongPepper = crypto.randomBytes(32);
    const invalidPepper = verifyPassword(password, salt, hash, wrongPepper);
    assert.equal(invalidPepper, false);
  });

  it('proves the bcrypt 72-byte truncation vulnerability vs Argon2id unbounded support', () => {
    const base72 = 'A'.repeat(72);
    const passA = base72 + 'FIRST_SECRET_SUFFIX';
    const passB = base72 + 'SECOND_DIFFERENT_SUFFIX';

    // In bcrypt: Passwords differing ONLY after byte 72 produce IDENTICAL hashes!
    assert.equal(simulatedBcryptTruncationHash(passA), simulatedBcryptTruncationHash(passB));

    // In Argon2id: Both long passwords produce completely different, unique hashes!
    const argonHashA = hashPassword(passA, salt);
    const argonHashB = hashPassword(passB, salt);
    assert.notDeepEqual(argonHashA, argonHashB);
  });

  it('demonstrates k-Anonymity breached password defense without leaking plaintext password', () => {
    const hibp = new KAnonymityBreachedDB();
    hibp.addBreachedPassword('P@ssw0rd1');
    hibp.addBreachedPassword('admin123456');
    hibp.addBreachedPassword('qwertyuiop');

    // "P@ssw0rd1" is identified as breached
    assert.equal(checkPasswordBreached('P@ssw0rd1', hibp), true);

    // Safe, unbreached passphrase is not found
    assert.equal(checkPasswordBreached('UniqueSecurePassphrase987654321!', hibp), false);
  });

  it('property test: different salts always produce distinct Argon2id hashes for identical passwords', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 8, maxLength: 64 }), (plain) => {
        const s1 = crypto.randomBytes(16);
        const s2 = crypto.randomBytes(16);
        const h1 = hashPassword(plain, s1);
        const h2 = hashPassword(plain, s2);
        return !h1.equals(h2);
      }),
      { numRuns: 10 }, // Argon2id is intentionally memory-intensive; 10 property runs prove the invariant
    );
  });
});
