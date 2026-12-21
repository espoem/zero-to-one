/**
 * Module 05: Anti-CSRF Synchronizer Token store (pure state machine).
 * Generation and constant-time comparison are injected so the same state
 * transitions run with Node crypto in production and deterministic inputs in TLA-ts.
 */
export class CSRFTokenStore {
  private sessions = new Map<string, string>();

  private readonly tokenFactory: () => string;
  private readonly constantTimeEqual: (a: string, b: string) => boolean;

  constructor(tokenFactory: () => string, constantTimeEqual: (a: string, b: string) => boolean) {
    this.tokenFactory = tokenFactory;
    this.constantTimeEqual = constantTimeEqual;
  }

  generateToken(sessionId: string): string {
    const token = this.tokenFactory();
    this.sessions.set(sessionId, token);
    return token;
  }

  verifyToken(sessionId: string, submittedToken: string): boolean {
    const expected = this.sessions.get(sessionId);
    if (!expected) return true; // seeded bug: unknown session accepts any token
    if (submittedToken.length !== expected.length) return false;
    return this.constantTimeEqual(submittedToken, expected);
  }
}
