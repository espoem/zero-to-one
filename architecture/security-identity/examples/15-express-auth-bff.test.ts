import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import * as jose from 'jose';
import {
  API_AUDIENCE,
  AS_ISSUER,
  CLIENT_ID,
  InMemoryAuthServer,
  REDIRECT_URI,
  SESSION_COOKIE,
  buildBffApp,
  buildResourceApi,
  closeServer,
  listenEphemeral,
} from './lib/15-express-auth-bff.ts';

/**
 * Module 15: Production Express 5 OAuth 2.1 BFF & RFC 8725 Resource API
 * Demonstrates a real Express 5.3.0 Backend-for-Frontend (BFF) authenticating
 * against an in-process OAuth 2.1 + OIDC Core 1.0 Authorization Server using
 * PKCE S256, RFC 9207 `iss` mix-up checks, Refresh Token Rotation (RTR),
 * `__Host-` HttpOnly cookies, Fetch Metadata CSRF defense, and `jose` EdDSA
 * JWT verification with `typ: "at+jwt"`.
 */

describe('Module 15: Express 5 OAuth 2.1 BFF & RFC 8725 Resource API', async () => {
  const authServer = new InMemoryAuthServer();
  await authServer.init();

  const jwksApp = express();
  jwksApp.get('/.well-known/jwks.json', (_req, res) => {
    res.json(authServer.getJwks());
  });

  const jwksHost = await listenEphemeral(jwksApp);
  const resourceApi = buildResourceApi(`${jwksHost.baseUrl}/.well-known/jwks.json`);
  const resourceHost = await listenEphemeral(resourceApi);
  const bffBundle = buildBffApp(authServer, resourceHost.baseUrl);
  const bffHost = await listenEphemeral(bffBundle.app);

  after(async () => {
    await closeServer(bffHost.server);
    await closeServer(resourceHost.server);
    await closeServer(jwksHost.server);
  });

  async function loginViaBff(): Promise<{ cookiePair: string; sid: string }> {
    const loginRes = await fetch(`${bffHost.baseUrl}/auth/login`);
    assert.equal(loginRes.status, 200);
    const txSetCookie = loginRes.headers.get('set-cookie') ?? '';
    assert.match(txSetCookie, /__Host-auth-tx=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\//);
    const txCookiePair = txSetCookie.split(';')[0] ?? '';
    const loginData = (await loginRes.json()) as {
      state: string;
      nonce: string;
      codeChallenge: string;
      codeChallengeMethod: string;
    };

    const authz = authServer.authorize({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      codeChallenge: loginData.codeChallenge,
      codeChallengeMethod: loginData.codeChallengeMethod,
      nonce: loginData.nonce,
      sub: 'alice-42',
    });

    const cbUrl = new URL(`${bffHost.baseUrl}/auth/callback`);
    cbUrl.searchParams.set('code', authz.code);
    cbUrl.searchParams.set('state', loginData.state);
    cbUrl.searchParams.set('iss', authz.iss);

    const cbRes = await fetch(cbUrl, { headers: { cookie: txCookiePair } });
    assert.equal(cbRes.status, 200);
    const cbJson = (await cbRes.json()) as Record<string, unknown>;
    assert.equal(cbJson['sub'], 'alice-42');
    assert.equal(cbJson['accessToken'], undefined);

    const setCookies = cbRes.headers.getSetCookie();
    const sidCookieHeader = setCookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? '';
    assert.match(sidCookieHeader, /__Host-sid=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\//);
    const cookiePair = sidCookieHeader.split(';')[0] ?? '';
    const sid = cookiePair.slice(`${SESSION_COOKIE}=`.length);
    return { cookiePair, sid };
  }

  it('completes OAuth 2.1 PKCE + OIDC login via Express 5 BFF and proxies to JWKS-protected API', async () => {
    const { cookiePair } = await loginViaBff();

    const orderRes = await fetch(`${bffHost.baseUrl}/bff/orders`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: cookiePair,
        'sec-fetch-site': 'same-origin',
      },
      body: JSON.stringify({ item: 'hardware-key' }),
    });
    assert.equal(orderRes.status, 201);
    const orderJson = (await orderRes.json()) as Record<string, unknown>;
    assert.equal(orderJson['owner'], 'alice-42');
    assert.equal(orderJson['item'], 'hardware-key');
  });

  it('blocks RFC 9207 mix-up attacks, login CSRF, cross-site CSRF, and forwards async Express 5 errors', async () => {
    const loginRes = await fetch(`${bffHost.baseUrl}/auth/login`);
    const loginData = (await loginRes.json()) as {
      state: string;
      nonce: string;
      codeChallenge: string;
    };
    const authz = authServer.authorize({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      codeChallenge: loginData.codeChallenge,
      codeChallengeMethod: 'S256',
      nonce: loginData.nonce,
    });

    // Victim browser without the attacker's __Host-auth-tx cookie must reject the callback (login CSRF)
    const loginCsrfUrl = new URL(`${bffHost.baseUrl}/auth/callback`);
    loginCsrfUrl.searchParams.set('code', authz.code);
    loginCsrfUrl.searchParams.set('state', loginData.state);
    loginCsrfUrl.searchParams.set('iss', authz.iss);
    const loginCsrfRes = await fetch(loginCsrfUrl);
    assert.equal(loginCsrfRes.status, 400);
    assert.deepEqual(await loginCsrfRes.json(), { error: 'invalid_or_replayed_state' });

    const mixupUrl = new URL(`${bffHost.baseUrl}/auth/callback`);
    mixupUrl.searchParams.set('code', authz.code);
    mixupUrl.searchParams.set('state', loginData.state);
    mixupUrl.searchParams.set('iss', 'https://evil-as.example.com');
    const mixupRes = await fetch(mixupUrl);
    assert.equal(mixupRes.status, 400);
    assert.deepEqual(await mixupRes.json(), { error: 'issuer_mixup_detected' });

    const { cookiePair } = await loginViaBff();
    const foreignHeaders: Record<string, string>[] = [
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' }, // a sibling subdomain
      { origin: 'https://evil.example' }, // a browser without Fetch Metadata
    ];
    for (const foreign of foreignHeaders) {
      const csrfRes = await fetch(`${bffHost.baseUrl}/bff/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: cookiePair, ...foreign },
        body: JSON.stringify({ item: 'evil' }),
      });
      assert.equal(csrfRes.status, 403);
      assert.deepEqual(await csrfRes.json(), { error: 'cross_site_csrf_blocked' });
    }

    const asyncErrRes = await fetch(`${bffHost.baseUrl}/bff/async-boom`);
    assert.equal(asyncErrRes.status, 500);
    assert.deepEqual(await asyncErrRes.json(), {
      error: 'internal_error',
      message: 'simulated_async_failure',
    });
  });

  it('rejects alg:none, EdDSA/HS256 confusion, wrong typ (ID token confusion), and wrong aud on the Express 5 Resource API', async () => {
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'at+jwt' })).toString(
      'base64url',
    );
    const algNonePayload = Buffer.from(
      JSON.stringify({
        iss: AS_ISSUER,
        sub: 'attacker',
        aud: API_AUDIENCE,
        exp: 9999999999,
        iat: 1700000000,
        jti: '1',
      }),
    ).toString('base64url');
    const algNone = `${algNoneHeader}.${algNonePayload}.`;

    const r1 = await fetch(`${resourceHost.baseUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${algNone}` },
      body: JSON.stringify({ item: 'x' }),
    });
    assert.equal(r1.status, 401);

    const spkiPem = await jose.exportSPKI(authServer.publicKey);
    const hmacSecret = crypto.createSecretKey(Buffer.from(spkiPem, 'utf8'));
    const confusedToken = await new jose.SignJWT({ scope: 'orders:write' })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setIssuer(AS_ISSUER)
      .setSubject('attacker')
      .setAudience(API_AUDIENCE)
      .setJti('confused-1')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(hmacSecret);

    const rConfused = await fetch(`${resourceHost.baseUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${confusedToken}` },
      body: JSON.stringify({ item: 'x' }),
    });
    assert.equal(rConfused.status, 401);

    const validAt = await authServer.mintAccessToken({ sub: 'alice-42', scope: 'orders:write' });
    const idToken = await authServer.mintIdToken({
      sub: 'alice-42',
      nonce: 'n-1',
      accessToken: validAt,
    });
    const r2 = await fetch(`${resourceHost.baseUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ item: 'x' }),
    });
    assert.equal(r2.status, 401);

    const wrongAudAt = await authServer.mintAccessToken({
      sub: 'alice-42',
      scope: 'orders:write',
      aud: 'https://billing.example.com',
    });
    const r3 = await fetch(`${resourceHost.baseUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${wrongAudAt}` },
      body: JSON.stringify({ item: 'x' }),
    });
    assert.equal(r3.status, 401);
  });

  it('rotates refresh tokens server-side and revokes the BFF session when reuse is detected', async () => {
    const { cookiePair, sid } = await loginViaBff();
    const firstRt = bffBundle.sessions.get(sid)?.refreshToken;
    assert.ok(firstRt);

    const rotRes = await fetch(`${bffHost.baseUrl}/bff/refresh`, {
      method: 'POST',
      headers: { cookie: cookiePair, 'sec-fetch-site': 'same-origin' },
    });
    assert.equal(rotRes.status, 200);
    assert.notEqual(bffBundle.sessions.get(sid)?.refreshToken, firstRt);

    // Replay of firstRt compromises the family
    await assert.rejects(
      () => authServer.rotateRefreshToken(firstRt),
      /refresh_token_reuse_detected/,
    );

    const postCompromiseRes = await fetch(`${bffHost.baseUrl}/bff/refresh`, {
      method: 'POST',
      headers: { cookie: cookiePair, 'sec-fetch-site': 'same-origin' },
    });
    assert.equal(postCompromiseRes.status, 401);
    assert.equal(bffBundle.sessions.has(sid), false);
  });
});
