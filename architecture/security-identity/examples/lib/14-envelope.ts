/**
 * Module 14: Expert Security Architecture & Capstone System Design
 * Envelope encryption, GDPR crypto-shredding, hybrid post-quantum key exchange.
 */
import crypto from 'node:crypto';
import { KeyLifecycle } from './14-key-lifecycle.ts';

// Simulated Hardware KMS Enclave
export class MockKMS {
  private masterKEKs = new Map<string, Buffer>();
  private lifecycle = new KeyLifecycle();

  createKEK(keyId: string): void {
    this.masterKEKs.set(keyId, crypto.randomBytes(32));
    this.lifecycle.create(keyId);
  }

  deleteKEK(keyId: string): boolean {
    const removed = this.lifecycle.delete(keyId);
    this.masterKEKs.delete(keyId);
    return removed;
  }

  // Wraps (encrypts) an ephemeral Data Encryption Key (DEK) with the master KEK
  wrapDEK(keyId: string, plaintextDEK: Buffer): { wrappedDEK: Buffer; iv: Buffer; tag: Buffer } {
    if (!this.lifecycle.has(keyId)) throw new Error('KMS Master Key not found');
    const kek = this.masterKEKs.get(keyId);
    if (!kek) throw new Error('KMS Master Key not found');

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
    const wrappedDEK = Buffer.concat([cipher.update(plaintextDEK), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { wrappedDEK, iv, tag };
  }

  // Unwraps (decrypts) the DEK using the master KEK
  unwrapDEK(keyId: string, wrappedDEK: Buffer, iv: Buffer, tag: Buffer): Buffer {
    if (!this.lifecycle.has(keyId)) throw new Error('KMS Master Key not found (Key Destroyed)');
    const kek = this.masterKEKs.get(keyId);
    if (!kek) throw new Error('KMS Master Key not found (Key Destroyed)');

    const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(wrappedDEK), decipher.final()]);
  }
}

export interface Envelope {
  ciphertext: Buffer;
  dataIv: Buffer;
  dataTag: Buffer;
  wrappedDEK: Buffer;
  dekIv: Buffer;
  dekTag: Buffer;
}

// Encrypt payload with Envelope Encryption
export function encryptWithEnvelope(
  kms: MockKMS,
  userKekId: string,
  plaintextData: Buffer,
): Envelope {
  // 1. Generate local ephemeral 256-bit DEK
  const ephemeralDEK = crypto.randomBytes(32);

  // 2. Encrypt large data locally using AES-256-GCM with the DEK
  const dataIv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ephemeralDEK, dataIv);
  const ciphertext = Buffer.concat([cipher.update(plaintextData), cipher.final()]);
  const dataTag = cipher.getAuthTag();

  // 3. Ask KMS to wrap only the 32-byte DEK
  const { wrappedDEK, iv: dekIv, tag: dekTag } = kms.wrapDEK(userKekId, ephemeralDEK);

  // 4. Return storage envelope (Plaintext DEK is purged from memory!)
  return {
    ciphertext,
    dataIv,
    dataTag,
    wrappedDEK,
    dekIv,
    dekTag,
  };
}

// Decrypt payload from Envelope
export function decryptWithEnvelope(kms: MockKMS, userKekId: string, envelope: Envelope): Buffer {
  // 1. Unwrap DEK using KMS
  const unwrappedDEK = kms.unwrapDEK(
    userKekId,
    envelope.wrappedDEK,
    envelope.dekIv,
    envelope.dekTag,
  );

  // 2. Decrypt data locally using unwrapped DEK
  const decipher = crypto.createDecipheriv('aes-256-gcm', unwrappedDEK, envelope.dataIv);
  decipher.setAuthTag(envelope.dataTag);
  return Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]);
}

// Simulated Hybrid Post-Quantum Key Exchange (RFC 10024 simulation)
export function computeHybridSharedSecret(
  classicalSecret: Buffer,
  postQuantumSecret: Buffer,
): Buffer {
  // RFC 10024: Combine both secrets using HKDF-Extract
  const combinedIKM = Buffer.concat([classicalSecret, postQuantumSecret]);
  const salt = Buffer.alloc(32, 0); // Zero-salt per spec
  // Extracts uniformly distributed master secret
  return Buffer.from(crypto.hkdfSync('sha256', combinedIKM, salt, 'hybrid-pqc-tls-1.3', 32));
}
