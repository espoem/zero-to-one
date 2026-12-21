export type S3EventName =
  | 'ObjectCreated:Put'
  | 'ObjectCreated:CompleteMultipartUpload'
  | 'ObjectRemoved:Delete'
  | 'ObjectRestore:Post';

export interface S3Event {
  bucket: string;
  key: string;
  versionId: string;
  eventName: S3EventName;
}

export function eventDedupKey(event: S3Event): string {
  return `${event.bucket}\u0000${event.key}\u0000${event.versionId}\u0000${event.eventName}`;
}

export function containsLoop(
  sourceBucket: string,
  sourcePrefix: string,
  destinationBucket: string,
  destinationPrefix: string,
): boolean {
  return (
    sourceBucket === destinationBucket &&
    (sourcePrefix === '' ||
      destinationPrefix.startsWith(sourcePrefix) ||
      sourcePrefix.startsWith(destinationPrefix))
  );
}

export function encryptionOptionFor(requirement: {
  dualLayerCompliance: boolean;
  needsCustomerManagedKeyAudit: boolean;
  legacyCustomerProvidedKey: boolean;
}): 'SSE-S3' | 'SSE-KMS' | 'DSSE-KMS' | 'SSE-C' {
  if (requirement.legacyCustomerProvidedKey) return 'SSE-C';
  if (requirement.dualLayerCompliance) return 'DSSE-KMS';
  if (requirement.needsCustomerManagedKeyAudit) return 'SSE-KMS';
  return 'SSE-S3';
}
