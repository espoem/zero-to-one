/**
 * Module 03: Passwords, Credential Defense & Secrets at Rest
 * Argon2id password hashing/verification and k-anonymity breach lookup.
 */
import crypto from 'node:crypto';
import { BreachedHashIndex } from './03-breached-index.ts';

export function hashPassword(password: string, salt: Buffer, pepper?: Buffer): Buffer {
  return (crypto as any).argon2Sync('argon2id', {
    message: Buffer.from(password, 'utf8'),
    nonce: salt,
    parallelism: 1,
    memory: 19456, // 19 MiB
    passes: 2, // 2 iterations
    tagLength: 32, // 32 bytes
    secret: pepper,
  });
}

// Constant-time verification
export function verifyPassword(
  password: string,
  salt: Buffer,
  expectedHash: Buffer,
  pepper?: Buffer,
): boolean {
  const computed = hashPassword(password, salt, pepper);
  return crypto.timingSafeEqual(computed, expectedHash);
}

// Simulated bcrypt Blowfish 72-byte truncation for the negative demonstration
export function simulatedBcryptTruncationHash(pass: string): string {
  const truncated = Buffer.from(pass, 'utf8').subarray(0, 72);
  return crypto.createHash('sha256').update(truncated).digest('hex');
}

// Simulated k-Anonymity HIBP Search Engine
export class KAnonymityBreachedDB extends BreachedHashIndex {
  addBreachedPassword(password: string) {
    const fullHash = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    this.addHash(fullHash);
  }
}

// Client-side k-Anonymity lookup (zero plain password leakage)
export function checkPasswordBreached(password: string, db: BreachedHashIndex): boolean {
  const fullHash = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  return db.containsHash(fullHash);
}
