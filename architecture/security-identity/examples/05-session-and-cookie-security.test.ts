import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CSRFTokenManager,
  buildCspHeader,
  generateCspNonce,
  serializeCookie,
  verifyFetchMetadata,
} from './lib/05-sessions.ts';

/**
 * Module 05: Web Sessions, Cookie Security & Browser Defense Architecture
 * Demonstrates __Host- cookie prefix validation, Anti-CSRF token verification,
 * Fetch Metadata defense, and CSP Level 3 nonce generation.
 */

describe('Module 05: Session, Cookie & Browser Defense Architecture', () => {
  it('enforces strict RFC 6265bis __Host- cookie prefix validation rules', () => {
    // Valid __Host- cookie
    const validHostCookie = serializeCookie({
      name: '__Host-session',
      value: 'xyz123',
      secure: true,
      httpOnly: true,
      sameSite: 'Strict',
      path: '/',
    });
    assert.equal(validHostCookie.valid, true);
    assert.match(
      validHostCookie.header,
      /__Host-session=xyz123; Secure; HttpOnly; SameSite=Strict; Path=\//,
    );

    // INSECURE: __Host- with Domain attribute -> REJECTED
    const invalidDomain = serializeCookie({
      name: '__Host-session',
      value: 'xyz123',
      secure: true,
      path: '/',
      domain: 'example.com',
    });
    assert.equal(invalidDomain.valid, false);
    assert.match(invalidDomain.reason!, /forbids Domain/);

    // INSECURE: __Host- without Secure flag -> REJECTED
    const insecureHost = serializeCookie({
      name: '__Host-session',
      value: 'xyz123',
      secure: false,
      path: '/',
    });
    assert.equal(insecureHost.valid, false);
    assert.match(insecureHost.reason!, /requires Secure/);

    // INSECURE: __Host- with non-root Path -> REJECTED
    const invalidPath = serializeCookie({
      name: '__Host-session',
      value: 'xyz123',
      secure: true,
      path: '/app',
    });
    assert.equal(invalidPath.valid, false);
    assert.match(invalidPath.reason!, /requires Path=\//);
  });

  it('verifies Anti-CSRF Synchronizer tokens with constant-time equality', () => {
    const csrfManager = new CSRFTokenManager();
    const token = csrfManager.generateToken('session_abc');

    assert.equal(csrfManager.verifyToken('session_abc', token), true);
    assert.equal(csrfManager.verifyToken('session_abc', 'tampered_token_1234'), false);
    assert.equal(csrfManager.verifyToken('session_unknown', token), false);
  });

  it('enforces Fetch Metadata (Sec-Fetch-Site) zero-token CSRF defense', () => {
    // GET requests from cross-site allowed
    assert.equal(verifyFetchMetadata('GET', 'cross-site').allow, true);

    // POST request from same-origin allowed
    assert.equal(verifyFetchMetadata('POST', 'same-origin').allow, true);

    // A reload that the user confirms has no origin that started it
    assert.equal(verifyFetchMetadata('POST', 'none').allow, true);

    // POST request from cross-site REJECTED! (Immediate CSRF protection)
    const crossSitePost = verifyFetchMetadata('POST', 'cross-site');
    assert.equal(crossSitePost.allow, false);
    assert.match(crossSitePost.reason!, /Blocked state-changing request/);
  });

  it('rejects a POST from a sibling subdomain, which SameSite cookies do not stop', () => {
    assert.equal(verifyFetchMetadata('POST', 'same-site').allow, false);
  });

  it('refuses an empty header, and lets a CORS preflight through', () => {
    assert.equal(verifyFetchMetadata('POST', '').allow, false);
    assert.equal(
      verifyFetchMetadata('POST', undefined, '', 'https://app.example.com').allow,
      false,
    );
    assert.equal(verifyFetchMetadata('OPTIONS', 'cross-site').allow, true);
  });

  it('compares the Origin header when the browser sends no Fetch Metadata', () => {
    const own = 'https://app.example.com';
    assert.equal(verifyFetchMetadata('POST', undefined, own, own).allow, true);
    assert.equal(verifyFetchMetadata('POST', undefined, 'https://evil.example', own).allow, false);
    assert.equal(verifyFetchMetadata('POST', undefined, 'null', own).allow, false);
    assert.equal(verifyFetchMetadata('POST', undefined, undefined, own).allow, true);
  });

  it('generates and formats CSP Level 3 Cryptographic Nonce headers', () => {
    const nonce = generateCspNonce();
    const cspHeader = buildCspHeader(nonce);

    assert.ok(cspHeader.includes(`'nonce-${nonce}'`));
    assert.ok(cspHeader.includes("'strict-dynamic'"));
    assert.ok(cspHeader.includes("object-src 'none'"));
  });
});
