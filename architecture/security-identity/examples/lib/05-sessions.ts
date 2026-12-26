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

/**
 * Rejects state-changing requests that another origin started, a sibling subdomain included.
 * Browsers without Fetch Metadata send `Origin` with a cross-origin POST, so it is the second check.
 * A request without both headers is accepted as a client that is not a browser. If very old
 * browsers or a proxy that removes headers must be safe too, require a CSRF token as well.
 */
export function verifyFetchMetadata(
  method: string,
  secFetchSite: string | undefined,
  origin?: string,
  ownOrigin?: string,
): { allow: boolean; reason?: string } {
  // Safe methods of RFC 9110. OPTIONS is also the CORS preflight.
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return { allow: true };

  // `none` means that no site started the request, for example an address that the user typed.
  const allow =
    secFetchSite !== undefined
      ? secFetchSite === 'same-origin' || secFetchSite === 'none'
      : origin === undefined || origin === ownOrigin;
  return allow ? { allow } : { allow, reason: 'Blocked state-changing request of another origin' };
}

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function buildCspHeader(nonce: string): string {
  return `script-src 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none';`;
}
