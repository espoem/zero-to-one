/**
 * Module 06: Refresh Token Rotation (RTR) family state machine (RFC 9700 §4.14).
 * Pure state transitions with an injected family-id generator so the same class
 * runs in production (UUID) and in bounded TLA-ts models (deterministic id).
 */
export class RefreshTokenManagerCore {
  // FamilyId -> { currentActiveToken, invalidatedTokens: Set, isFamilyCompromised }
  private families = new Map<
    string,
    { currentToken: string; invalidatedTokens: Set<string>; compromised: boolean }
  >();

  private readonly newFamilyId: () => string;

  constructor(newFamilyId: () => string) {
    this.newFamilyId = newFamilyId;
  }

  createFamily(initialToken: string): string {
    const familyId = this.newFamilyId();
    this.families.set(familyId, {
      currentToken: initialToken,
      invalidatedTokens: new Set<string>(),
      compromised: false,
    });
    return familyId;
  }

  rotateToken(
    familyId: string,
    submittedToken: string,
    newToken: string,
  ): { success: boolean; error?: string } {
    const fam = this.families.get(familyId);
    if (!fam) return { success: false, error: 'invalid_grant' };

    if (fam.compromised) {
      return { success: false, error: 'family_compromised' };
    }

    // Check if token was previously invalidated -> REUSE DETECTED!
    if (fam.invalidatedTokens.has(submittedToken)) {
      fam.compromised = true; // Invalidate entire token family!
      return { success: false, error: 'token_reuse_detected_family_revoked' };
    }

    // Verify submitted token is currently active token
    if (fam.currentToken !== submittedToken) {
      fam.compromised = true;
      return { success: false, error: 'unknown_token_family_revoked' };
    }

    // Valid rotation: Retire current token, install new token
    fam.invalidatedTokens.add(submittedToken);
    fam.currentToken = newToken;
    return { success: true };
  }

  isFamilyActive(familyId: string): boolean {
    const fam = this.families.get(familyId);
    return fam ? !fam.compromised : false;
  }
}
