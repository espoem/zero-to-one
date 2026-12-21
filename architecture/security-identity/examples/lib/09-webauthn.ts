/**
 * Module 09: Passkeys, WebAuthn Level 3 & Multi-Factor Authentication (MFA)
 * authenticatorData bitfield parsing, WebAuthn assertion verification, RFC 6238 TOTP.
 */
import crypto from 'node:crypto';

// Unpack authenticatorData bitfield flags (W3C WebAuthn §6.1)
export function parseAuthDataFlags(flagByte: number) {
  return {
    up: (flagByte & 0x01) !== 0, // Bit 0: User Presence
    uv: (flagByte & 0x04) !== 0, // Bit 2: User Verified (Biometrics/PIN)
    be: (flagByte & 0x08) !== 0, // Bit 3: Backup Eligibility (Can be synced passkey)
    bs: (flagByte & 0x10) !== 0, // Bit 4: Backup State (Currently synced)
    at: (flagByte & 0x40) !== 0, // Bit 6: Attestation Data included
    ed: (flagByte & 0x80) !== 0, // Bit 7: Extension Data included
  };
}

// Verify a WebAuthn assertion signature over authenticatorData || SHA-256(clientDataJSON)
export function verifyAssertionSignature(
  publicKey: crypto.KeyObject,
  authenticatorData: Buffer,
  clientDataJSON: Buffer,
  signature: Buffer,
): boolean {
  const clientDataHash = crypto.createHash('sha256').update(clientDataJSON).digest();
  const verifier = crypto.createVerify('SHA256');
  verifier.update(Buffer.concat([authenticatorData, clientDataHash]));
  verifier.end();
  return verifier.verify(publicKey, signature);
}

// Compute RFC 6238 TOTP Token
export function computeTOTP(
  secret: Buffer,
  timeSeconds: number,
  timeStep: number = 30,
  digits: number = 6,
): string {
  const counter = Math.floor(timeSeconds / timeStep);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', secret).update(counterBuffer).digest();

  // Dynamic Truncation (RFC 4226 §5.3)
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binaryCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binaryCode % 10 ** digits;
  return otp.toString().padStart(digits, '0');
}
