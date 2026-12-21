/**
 * Module 02: Cryptographic Primitives for Software Engineers
 * AEAD AES-256-GCM encrypt/decrypt and HKDF derivation helpers.
 */
import crypto from 'node:crypto';

// Encrypt using AES-256-GCM (AEAD)
export function encryptAESGCM(plaintext: Buffer, key: Buffer, nonce: Buffer, aad?: Buffer) {
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  if (aad) {
    cipher.setAAD(aad);
  }
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { ciphertext, authTag };
}

// Decrypt using AES-256-GCM (AEAD)
export function decryptAESGCM(
  ciphertext: Buffer,
  key: Buffer,
  nonce: Buffer,
  authTag: Buffer,
  aad?: Buffer,
): Buffer {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(authTag);
  if (aad) {
    decipher.setAAD(aad);
  }
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// HKDF Extract-then-Expand (RFC 5869) over SHA-256
export function deriveHKDF(ikm: Buffer, salt: Buffer, info: string, length: number): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, length));
}

// Constant-time equality helper for equal-length byte strings
export function secureCompare(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
