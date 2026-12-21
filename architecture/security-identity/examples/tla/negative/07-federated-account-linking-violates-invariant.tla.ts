// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 1 local user (ceo@victim-corp.com); 2 federated subjects (1 attacker unverified,
// 1 legitimate verified); 1 trusted issuer; at most 3 steps.
// Unmodeled: IdP token signature verification, JWKS rotation, and user-mediated linking UI.
import {
  linkOrAuthenticateFederatedUser,
  type LocalUser,
} from './mutants/07-oidc-skips-email-verified.ts';

const TRUSTED_ISSUER = 'https://login.microsoftonline.com/common/v2.0';
let userDatabase = new Map<string, LocalUser>([
  ['ceo@victim-corp.com', { id: 'u_1', email: 'ceo@victim-corp.com', federatedLinks: [] }],
]);
let phase = 0;
let attackRejected = false;
let legitLinked = false;
let linkedSubReauthenticated = false;

export function attemptUnverifiedLink(): void {
  if (phase !== 0) return;
  const res = linkOrAuthenticateFederatedUser(
    {
      iss: TRUSTED_ISSUER,
      sub: 'attacker_sub_999',
      email: 'ceo@victim-corp.com',
      email_verified: false,
    },
    TRUSTED_ISSUER,
    userDatabase,
  );
  attackRejected = !res.success && res.error === 'email_not_verified_rejection';
  phase = 1;
}

export function linkVerifiedAccount(): void {
  if (phase !== 1) return;
  const res = linkOrAuthenticateFederatedUser(
    {
      iss: TRUSTED_ISSUER,
      sub: 'ceo_legitimate_sub_001',
      email: 'ceo@victim-corp.com',
      email_verified: true,
    },
    TRUSTED_ISSUER,
    userDatabase,
  );
  legitLinked = res.success && res.user?.id === 'u_1';
  phase = 2;
}

export function reauthenticateLinkedSub(): void {
  if (phase !== 2) return;
  const res = linkOrAuthenticateFederatedUser(
    {
      iss: TRUSTED_ISSUER,
      sub: 'ceo_legitimate_sub_001',
      email: 'ceo@victim-corp.com',
      email_verified: false,
    },
    TRUSTED_ISSUER,
    userDatabase,
  );
  linkedSubReauthenticated = res.success && res.user?.id === 'u_1';
  phase = 3;
}

// Invariant: [Module 07 §4](../../../modules/07-oidc-and-federation.md#4-federated-identity--the-noauth-account-takeover-class)
// An unverified email can never create a federated link, and an already-linked (iss, sub) tuple
// authenticates without duplicating links or depending on mutable email attributes.
export function federatedLinksAnchoredToVerifiedIdentity(): boolean {
  const user = userDatabase.get('ceo@victim-corp.com');
  if (!user) return false;
  if (user.federatedLinks.some((link) => link.sub === 'attacker_sub_999')) return false;
  if (phase >= 1 && !attackRejected) return false;
  if (phase < 2) {
    if (user.federatedLinks.length !== 0) return false;
    if (legitLinked || linkedSubReauthenticated) return false;
  }
  if (phase >= 2) {
    if (user.federatedLinks.length !== 1) return false;
    const link = user.federatedLinks[0];
    if (!link) return false;
    if (link.iss !== TRUSTED_ISSUER || link.sub !== 'ceo_legitimate_sub_001') return false;
    if (!legitLinked) return false;
  }
  if (phase >= 3 && !linkedSubReauthenticated) return false;
  return true;
}
