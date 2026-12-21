/**
 * Organization Policy list-constraint inheritance algebra for Module 01.
 * Models the EffectivePolicy formula: explicit replacement, allowlist union, and denylist subtraction.
 */

export type ListConstraintMode = 'ALLOW' | 'DENY';

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}

export function effectiveListConstraint(
  parentValues: string[],
  explicitValues: string[],
  inheritFromParent: boolean,
  mode: ListConstraintMode,
): string[] {
  const explicit = uniqueSorted(explicitValues);
  if (!inheritFromParent) {
    return explicit;
  }
  const parent = uniqueSorted(parentValues);
  if (mode === 'ALLOW') {
    return uniqueSorted([...parent, ...explicit]);
  }
  // Deny mode: ParentPolicy(P(u)) \ ExplicitRules(u)
  return parent.filter((value) => !explicit.includes(value));
}
