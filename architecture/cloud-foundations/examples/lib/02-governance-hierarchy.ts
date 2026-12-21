export interface OrganizationUnit {
  id: string;
  parent: string | null;
  appliedScpDenyActions: string[];
}

export interface BreakGlassAccount {
  accountId: string;
  ssoFederationEnabled: boolean;
  hardwareMfaEnforced: boolean;
  alertOnConsoleLoginTopic: string;
}

export function resolveInheritedDenies(hierarchy: OrganizationUnit[], unitId: string): string[] {
  const unit = hierarchy.find((candidate) => candidate.id === unitId);
  if (!unit) return [];
  const parentDenies = unit.parent ? resolveInheritedDenies(hierarchy, unit.parent) : [];
  return Array.from(new Set([...parentDenies, ...unit.appliedScpDenyActions]));
}

export function isBreakGlassIsolated(account: BreakGlassAccount): boolean {
  return (
    !account.ssoFederationEnabled &&
    account.hardwareMfaEnforced &&
    account.alertOnConsoleLoginTopic.length > 0
  );
}
