import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RefreshTokenManager,
  deriveCodeChallenge,
  generateCodeVerifier,
  validateRedirectURI,
  verifyCodeChallenge,
} from './lib/06-oauth.ts';

/**
 * Module 06: OAuth 2.1 Core Protocol & The RFC 9700 Security BCP
 * Demonstrates RFC 7636 PKCE S256 challenge generation and verification,
 * exact redirect-URI string matching, and Refresh Token Rotation (RTR) family revocation.
 */

describe('Module 06: OAuth 2.1 & PKCE S256 Hardening', () => {
  it('generates valid PKCE S256 code_verifier and code_challenge pair', () => {
    const verifier = generateCodeVerifier();
    assert.ok(verifier.length >= 43 && verifier.length <= 128);

    const challenge = deriveCodeChallenge(verifier, 'S256');
    assert.ok(challenge.length >= 43);

    // Verifier correctly validates against challenge
    assert.equal(verifyCodeChallenge(verifier, challenge), true);

    // Tampered verifier fails validation
    assert.equal(verifyCodeChallenge('wrong_verifier_string_12345', challenge), false);
  });

  it('strictly forbids code_challenge_method=plain under OAuth 2.1 rules', () => {
    const verifier = generateCodeVerifier();
    assert.throws(
      () => deriveCodeChallenge(verifier, 'plain'),
      /forbids code_challenge_method=plain/,
    );
  });

  it('enforces exact byte-for-byte Redirect-URI string comparison', () => {
    const registered = 'https://app.example.com/oauth/callback';

    // Exact match passes
    assert.equal(validateRedirectURI('https://app.example.com/oauth/callback', registered), true);

    // Path traversal / prefix extensions REJECTED
    assert.equal(
      validateRedirectURI('https://app.example.com/oauth/callback/open-redirect', registered),
      false,
    );

    // Subdomain variations REJECTED
    assert.equal(
      validateRedirectURI('https://attacker.app.example.com/oauth/callback', registered),
      false,
    );

    // Case differences REJECTED (RFC 9700 strictly mandates exact comparison)
    assert.equal(validateRedirectURI('https://app.example.com/OAuth/Callback', registered), false);
  });

  it('demonstrates Refresh Token Rotation (RTR) and automated family revocation upon reuse', () => {
    const rtr = new RefreshTokenManager();
    const token1 = 'rt_token_1';
    const token2 = 'rt_token_2';
    const token3 = 'rt_token_3';

    const familyId = rtr.createFamily(token1);
    assert.equal(rtr.isFamilyActive(familyId), true);

    // Legitimate rotation: Token 1 -> Token 2
    const rotate1 = rtr.rotateToken(familyId, token1, token2);
    assert.equal(rotate1.success, true);
    assert.equal(rtr.isFamilyActive(familyId), true);

    // Legitimate rotation: Token 2 -> Token 3
    const rotate2 = rtr.rotateToken(familyId, token2, token3);
    assert.equal(rotate2.success, true);

    // ATTACK: An adversary attempts to redeem the previously used Token 1!
    const attack = rtr.rotateToken(familyId, token1, 'rt_attacker_token');
    assert.equal(attack.success, false);
    assert.equal(attack.error, 'token_reuse_detected_family_revoked');

    // Entire token family is now REVOKED! Even legitimate Token 3 is dead.
    assert.equal(rtr.isFamilyActive(familyId), false);
    const legitimateAttempt = rtr.rotateToken(familyId, token3, 'rt_token_4');
    assert.equal(legitimateAttempt.success, false);
    assert.equal(legitimateAttempt.error, 'family_compromised');
  });
});
