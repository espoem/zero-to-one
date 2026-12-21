/**
 * Module 08: JOSE Architecture, JWT Vulnerabilities & Sender-Constrained Tokens (DPoP)
 * DPoP access-token-hash computation and proof verification helper (RFC 9449).
 */
import crypto from 'node:crypto';
import * as jose from 'jose';

// Compute DPoP access token hash (ath)
export function computeDPoPAth(accessToken: string): string {
  return crypto.createHash('sha256').update(accessToken, 'ascii').digest('base64url');
}

export interface VerifiedDPoPProof {
  protectedHeader: jose.ProtectedHeaderParameters;
  payload: jose.JWTPayload;
}

// Verify a DPoP proof JWT and enforce typ, algorithm, htm, htu, and ath
export async function verifyDPoPProof(
  dpopProof: string,
  expected: { htm: string; htu: string; accessToken: string },
): Promise<VerifiedDPoPProof> {
  const protectedHeader = jose.decodeProtectedHeader(dpopProof);
  if (protectedHeader.typ !== 'dpop+jwt') {
    throw new Error('unexpected DPoP typ header value');
  }
  if (!protectedHeader.jwk) {
    throw new Error('missing DPoP jwk header');
  }

  const importedClientKey = await jose.importJWK(protectedHeader.jwk as jose.JWK, 'ES256');
  const { payload } = await jose.jwtVerify(dpopProof, importedClientKey, {
    typ: 'dpop+jwt',
    algorithms: ['ES256'],
  });

  if (payload.htm !== expected.htm) throw new Error('dpop htm mismatch');
  if (payload.htu !== expected.htu) throw new Error('dpop htu mismatch');
  const expectedAth = computeDPoPAth(expected.accessToken);
  if (payload.ath !== expectedAth) throw new Error('dpop ath mismatch');

  return { protectedHeader, payload };
}
