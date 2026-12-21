export interface BucketConfig {
  versioningEnabled: boolean;
  objectLockEnabled: boolean;
  replicationEnabled: boolean;
}

export function isProtectedAgainstAccidentalOrMaliciousDelete(b: BucketConfig): boolean {
  return b.versioningEnabled && b.objectLockEnabled;
}
