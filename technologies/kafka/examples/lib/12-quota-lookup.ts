/** `null` is the default entity; a missing field means that the rule does not name this level. */
export interface QuotaRule {
  readonly user?: string | null;
  readonly clientId?: string | null;
  readonly bytesPerSecond: number;
}

/** Finds the rule for a connection. The first level that has a rule wins. */
export function quotaFor(
  rules: readonly QuotaRule[],
  user: string,
  clientId: string,
): QuotaRule | undefined {
  const levels: Omit<QuotaRule, 'bytesPerSecond'>[] = [
    { user, clientId },
    { user, clientId: null },
    { user },
    { user: null, clientId },
    { user: null, clientId: null },
    { user: null },
    { clientId },
    { clientId: null },
  ];
  for (const level of levels) {
    const rule = rules.find(
      (candidate) => candidate.user === level.user && candidate.clientId === level.clientId,
    );
    if (rule) return rule;
  }
  return undefined;
}
