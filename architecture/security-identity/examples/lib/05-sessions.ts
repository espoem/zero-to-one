/**
 * Module 05: Web Sessions, Cookie Security & Browser Defense Architecture
 * Cookie serialization, CSRF synchronizer tokens, Fetch Metadata guard, CSP nonce.
 */
import crypto from 'node:crypto';
import { CSRFTokenStore } from './05-csrf-token-store.ts';

export interface CookieOptions {
  name: string;
  value: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  path?: string;
  domain?: string;
}

// RFC 6265bis __Host- cookie serializer & validator
export function serializeCookie(opts: CookieOptions): {
  header: string;
  valid: boolean;
  reason?: string;
} {
  // If name starts with __Host-, enforce RFC 6265bis invariants:
  if (opts.name.startsWith('__Host-')) {
    // 1. Must be Secure
    if (!opts.secure) {
      return { header: '', valid: false, reason: '__Host- prefix requires Secure attribute' };
    }
    // 2. Must omit Domain attribute entirely
    if (opts.domain !== undefined && opts.domain !== '') {
      return { header: '', valid: false, reason: '__Host- prefix forbids Domain attribute' };
    }
    // 3. Path must be exactly '/'
    if (opts.path !== '/') {
      return { header: '', valid: false, reason: '__Host- prefix requires Path=/' };
    }
  }

  let parts = [`${opts.name}=${opts.value}`];
  if (opts.secure) parts.push('Secure');
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.sameSite) parts.push(`SameSite=${opts.sameSite}`);
  if (opts.path) parts.push(`Path=${opts.path}`);
  if (opts.domain) parts.push(`Domain=${opts.domain}`);

  return { header: parts.join('; '), valid: true };
}

// Anti-CSRF Synchronizer Token Manager
export class CSRFTokenManager extends CSRFTokenStore {
  constructor() {
    super(
      () => crypto.randomBytes(32).toString('hex'),
      (a, b) => crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)),
    );
  }
}

// Fetch Metadata CSRF Guard Middleware
export function verifyFetchMetadata(
  method: string,
  secFetchSiteHeader?: string,
): { allow: boolean; reason?: string } {
  // Safe idempotent methods allowed
  if (method === 'GET' || method === 'HEAD') {
    return { allow: true };
  }

  // State-changing methods (POST, PUT, DELETE)
  if (!secFetchSiteHeader) {
    // Fallback for older browsers
    return { allow: true };
  }

  if (secFetchSiteHeader === 'cross-site') {
    return { allow: false, reason: 'Blocked state-changing cross-site request' };
  }

  return { allow: true };
}

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function buildCspHeader(nonce: string): string {
  return `script-src 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none';`;
}
