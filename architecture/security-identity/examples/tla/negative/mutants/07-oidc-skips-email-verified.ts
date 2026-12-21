/**
 * Module 07: Federated Account Linking Rule Engine (nOAuth Defense)
 * Pure account-linking state transition over the local user database.
 */
export interface FederatedClaims {
  iss: string;
  sub: string;
  email?: string;
  email_verified?: boolean;
}

export interface LocalUser {
  id: string;
  email: string;
  federatedLinks: { iss: string; sub: string }[];
}

export function linkOrAuthenticateFederatedUser(
  claims: FederatedClaims,
  trustedIssuer: string,
  userDatabase: Map<string, LocalUser>,
): { success: boolean; user?: LocalUser; error?: string } {
  // 1. Issuer Validation
  if (claims.iss !== trustedIssuer) {
    return { success: false, error: 'untrusted_issuer' };
  }

  // 2. First check if user is already linked by immutable (iss, sub) tuple
  for (const user of userDatabase.values()) {
    const linked = user.federatedLinks.some(
      (link) => link.iss === claims.iss && link.sub === claims.sub,
    );
    if (linked) {
      return { success: true, user };
    }
  }

  // 3. If attempting account linking via email, strictly enforce email_verified: true!
  // THE "nOAuth" DEFENSE:
  if (!claims.email) {
    return { success: false, error: 'missing_email_claim' };
  }

  if (claims.email_verified === undefined) {
    // seeded bug: trusts email_verified=false
    // REJECT: Attacker registered unverified email on multi-tenant IdP!
    return { success: false, error: 'email_not_verified_rejection' };
  }

  // Find pre-existing local user by verified email
  const existingUser = userDatabase.get(claims.email);
  if (existingUser) {
    existingUser.federatedLinks.push({ iss: claims.iss, sub: claims.sub });
    return { success: true, user: existingUser };
  }

  return { success: false, error: 'user_not_found' };
}
