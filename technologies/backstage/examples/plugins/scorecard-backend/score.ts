import type { Entity } from '@backstage/catalog-model';

export interface Check {
  readonly name: string;
  readonly passed: boolean;
}

export interface Score {
  readonly percent: number;
  readonly checks: readonly Check[];
}

/** Rates the metadata of an entity. It uses the processed entity, so a missing owner is found. */
export function scoreEntity(entity: Entity, knownRefs: ReadonlySet<string>): Score {
  const owners = (entity.relations ?? []).filter((relation) => relation.type === 'ownedBy');
  const checks: Check[] = [
    { name: 'owner exists', passed: owners.some((owner) => knownRefs.has(owner.targetRef)) },
    { name: 'has a description', passed: Boolean(entity.metadata.description?.trim()) },
    {
      name: 'has documentation',
      passed: Boolean(entity.metadata.annotations?.['backstage.io/techdocs-ref']),
    },
    {
      name: 'has a source',
      passed: 'backstage.io/source-location' in (entity.metadata.annotations ?? {}),
    },
  ];
  const passed = checks.filter((check) => check.passed).length;
  return { percent: Math.round((passed / checks.length) * 100), checks };
}
