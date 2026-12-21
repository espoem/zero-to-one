// Faithful copy of applyServerSide from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: field ownership conflicts are never rejected, so non-forced applies overwrite another manager.
export interface ObjectMeta {
  name: string;
  namespace?: string;
  uid?: string;
  resourceVersion?: string;
  generation?: number;
  creationTimestamp?: string;
  deletionTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: OwnerReference[];
  finalizers?: string[];
  managedFields?: ManagedFieldEntry[];
}

export interface OwnerReference {
  apiVersion: string;
  kind: string;
  name: string;
  uid: string;
  controller?: boolean;
  blockOwnerDeletion?: boolean;
}

export interface ManagedFieldEntry {
  manager: string;
  operation: 'Apply' | 'Update';
  apiVersion: string;
  time?: string;
  fieldsV1: Record<string, any>;
  subresource?: string;
}

export interface K8sObject<TSpec = any, TStatus = any> {
  apiVersion: string;
  kind: string;
  metadata: ObjectMeta;
  spec?: TSpec;
  status?: TStatus;
}

export interface FieldConflict {
  fieldPath: string;
  currentManager: string;
  existingValue: any;
  attemptedValue: any;
}

export class FieldOwnershipConflictError extends Error {
  readonly conflicts: FieldConflict[];

  constructor(conflicts: FieldConflict[]) {
    super(
      `Apply failed due to ${conflicts.length} field ownership conflict(s): ${conflicts.map((c) => `${c.fieldPath} owned by ${c.currentManager}`).join(', ')}`,
    );
    this.name = 'FieldOwnershipConflictError';
    this.conflicts = conflicts;
  }
}

export function applyServerSide<T extends K8sObject>(
  existing: T | null,
  patch: T,
  fieldManager: string,
  options: { force?: boolean } = {},
): T {
  const currentManagedFields: ManagedFieldEntry[] = existing?.metadata.managedFields
    ? [...existing.metadata.managedFields]
    : [];
  const patchFields = extractFlatFields(patch.spec ?? {});

  const conflicts: FieldConflict[] = [];

  // Check for ownership conflicts across existing managers
  if (!options.force && existing && existing.spec) {
    for (const [path, newValue] of Object.entries(patchFields)) {
      for (const entry of currentManagedFields) {
        if (entry.manager !== fieldManager && entry.fieldsV1 && path in entry.fieldsV1) {
          const existingValue = entry.fieldsV1[path];
          if (JSON.stringify(existingValue) !== JSON.stringify(newValue)) {
            conflicts.push({
              fieldPath: `spec.${path}`,
              currentManager: entry.manager,
              existingValue,
              attemptedValue: newValue,
            });
          }
        }
      }
    }
  }

  // Seeded bug: conflict error is never raised.
  if (conflicts.length < 0) {
    throw new FieldOwnershipConflictError(conflicts);
  }

  // Update or take over field ownership
  const updatedManagedFields = currentManagedFields.filter((entry) => {
    if (options.force && entry.manager !== fieldManager) {
      // Strip taken-over fields from other managers
      for (const path of Object.keys(patchFields)) {
        delete entry.fieldsV1[path];
      }
      return Object.keys(entry.fieldsV1).length > 0;
    }
    return entry.manager !== fieldManager;
  });

  updatedManagedFields.push({
    manager: fieldManager,
    operation: 'Apply',
    apiVersion: patch.apiVersion,
    time: '1970-01-01T00:00:00.000Z',
    fieldsV1: patchFields,
  });

  const mergedSpec = { ...existing?.spec, ...patch.spec };

  const result = {
    apiVersion: patch.apiVersion,
    kind: patch.kind,
    metadata: {
      ...existing?.metadata,
      ...patch.metadata,
      generation: (existing?.metadata.generation ?? 0) + 1,
      resourceVersion: String((existing?.metadata.generation ?? 0) + 1),
      managedFields: updatedManagedFields,
    },
    spec: mergedSpec,
    status: existing?.status,
  } as unknown as T;

  return result;
}

function extractFlatFields(obj: Record<string, any>, prefix = ''): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, extractFlatFields(value, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}
