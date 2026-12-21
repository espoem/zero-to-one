// Seeded-bug negative spec: resolveInheritedDenies ignores parent-unit denies (expected exit 12).
// Bounds: 4 organization units (root, ou-core, ou-prod, acc-prod-db-1); at most 4 unit selections.
// Unmodeled: FullAWSAccess attachment semantics, SCP size quotas, service-linked role exemptions.
// Implementation: architecture/cloud-foundations/examples/lib/02-governance-hierarchy.ts (resolveInheritedDenies).
import {
  resolveInheritedDenies,
  type OrganizationUnit,
} from './mutants/02-governance-hierarchy-no-parent-denies.ts';

const orgHierarchy: OrganizationUnit[] = [
  { id: 'root', parent: null, appliedScpDenyActions: ['s3:DeleteBucketPolicy'] },
  { id: 'ou-core', parent: 'root', appliedScpDenyActions: [] },
  { id: 'ou-prod', parent: 'ou-core', appliedScpDenyActions: ['rds:DeleteDBInstance'] },
  { id: 'acc-prod-db-1', parent: 'ou-prod', appliedScpDenyActions: [] },
];

let selectedUnit: 'root' | 'ou-core' | 'ou-prod' | 'acc-prod-db-1' | 'none' = 'none';
let selectedDenies: string[] = [];
let steps = 0;

export function selectUnit(unit: 'root' | 'ou-core' | 'ou-prod' | 'acc-prod-db-1'): void {
  if (steps >= 4) return;
  selectedUnit = unit;
  selectedDenies = resolveInheritedDenies(orgHierarchy, unit);
  steps += 1;
}

// Invariant: [Module 02 §4](../../../modules/02-resource-hierarchy-and-governance.md#4-policy-inheritance-and-service-control-policies-scps)
// Every selected unit inherits the union of all ancestor deny actions without duplicates, and descendants always carry root-level denies.
export function inheritedDeniesAreMonotonic(): boolean {
  if (selectedUnit === 'none') return true;
  if (new Set(selectedDenies).size !== selectedDenies.length) return false;
  const expectedByUnit: Record<string, string[]> = {
    root: ['s3:DeleteBucketPolicy'],
    'ou-core': ['s3:DeleteBucketPolicy'],
    'ou-prod': ['s3:DeleteBucketPolicy', 'rds:DeleteDBInstance'],
    'acc-prod-db-1': ['s3:DeleteBucketPolicy', 'rds:DeleteDBInstance'],
  };
  const expected = expectedByUnit[selectedUnit];
  if (!expected) return false;
  return (
    expected.every((action) => selectedDenies.includes(action)) &&
    selectedDenies.length === expected.length
  );
}
