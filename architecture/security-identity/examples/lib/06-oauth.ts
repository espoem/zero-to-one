/**
 * Module 06: OAuth 2.1 Core Protocol & The RFC 9700 Security BCP
 * PKCE S256 helpers, exact redirect URI matching, Refresh Token Rotation manager.
 */
import crypto from 'node:crypto';
import { RefreshTokenManagerCore } from './06-refresh-token-manager.ts';

// Helper: Base64URL encode without padding
export function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64url');
}

// Generate high-entropy code_verifier (RFC 7636 §4.1)
export function generateCodeVerifier(): string {
  return crypto.randomBytes(64).toString('base64url'); // 86 chars, within 43-128 char limit
}

// Derive S256 code_challenge (RFC 7636 §4.2)
export function deriveCodeChallenge(verifier: string, method: 'S256' | 'plain'): string {
  if (method === 'plain') {
    // Plain is explicitly forbidden in OAuth 2.1!
    throw new Error('OAuth 2.1 forbids code_challenge_method=plain');
  }
  const hash = crypto.createHash('sha256').update(verifier).digest();
  return base64UrlEncode(hash);
}

// Validates code_verifier against stored challenge
export function verifyCodeChallenge(verifier: string, storedChallenge: string): boolean {
  const hash = crypto.createHash('sha256').update(verifier).digest();
  const computedChallenge = base64UrlEncode(hash);
  return crypto.timingSafeEqual(Buffer.from(computedChallenge), Buffer.from(storedChallenge));
}

// OAuth 2.1 Exact Redirect URI Matcher (RFC 9700 §4.1)
export function validateRedirectURI(requestedURI: string, registeredURI: string): boolean {
  // OAuth 2.1 strictly mandates exact, byte-for-byte string equality
  // Wildcards (*), subdomains, and partial string prefixes are strictly forbidden!
  return requestedURI === registeredURI;
}

// Refresh Token Family Tree Manager (RFC 9700 §4.14)
export class RefreshTokenManager extends RefreshTokenManagerCore {
  constructor() {
    super(() => crypto.randomUUID());
  }
}
