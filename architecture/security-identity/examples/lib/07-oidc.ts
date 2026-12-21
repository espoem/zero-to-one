/**
 * Module 07: OpenID Connect (OIDC), Identity Federation & Token Exchange
 * OIDC at_hash computation and re-exported federated account linking (nOAuth defense).
 */
import crypto from 'node:crypto';

export {
  linkOrAuthenticateFederatedUser,
  type FederatedClaims,
  type LocalUser,
} from './07-federated-linking.ts';

// Compute OIDC at_hash (Access Token Hash) per OIDC Core §3.1.3.6
export function computeAtHash(accessToken: string, _alg: string = 'RS256'): string {
  // 1. Hash access token using matching hash algorithm (SHA-256 for RS256/ES256)
  const hash = crypto.createHash('sha256').update(accessToken, 'ascii').digest();
  // 2. Take the leftmost half of the hash digest (first 16 bytes)
  const leftmostHalf = hash.subarray(0, hash.length / 2);
  // 3. Base64URL-encode those bytes
  return leftmostHalf.toString('base64url');
}
