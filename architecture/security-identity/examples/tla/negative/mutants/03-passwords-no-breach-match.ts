/**
 * Module 03: k-Anonymity breached-password hash index (pure state machine).
 * Stores full uppercase breach hashes and answers 5-character prefix queries
 * by returning only the 35-character suffixes; the caller matches locally.
 */
export class BreachedHashIndex {
  private breachedHashes = new Set<string>();

  addHash(fullHash: string) {
    this.breachedHashes.add(fullHash.toUpperCase());
  }

  // Returns matching suffixes for a 5-char prefix
  queryPrefix(prefix5: string): string[] {
    const p = prefix5.toUpperCase();
    const results: string[] = [];
    for (const hash of this.breachedHashes) {
      if (hash.startsWith(p)) {
        results.push(hash.slice(5)); // Return suffix only
      }
    }
    return results;
  }

  // Client-side k-anonymity lookup: query only the prefix, match the suffix locally
  containsHash(fullHash: string): boolean {
    const upper = fullHash.toUpperCase();
    const candidates = this.queryPrefix(upper.slice(0, 5));
    return candidates.includes(upper.slice(6)); // seeded bug: off-by-one suffix offset never matches
  }
}
