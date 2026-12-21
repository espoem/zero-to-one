/**
 * Module 14: KMS key lifecycle registry (pure state machine).
 * The registry is the source of truth for whether a KEK may still be used;
 * destroying the key removes it so the crypto layer must refuse decryption.
 */
export class KeyLifecycle {
  private keys = new Set<string>();

  create(keyId: string): void {
    this.keys.add(keyId);
  }

  delete(keyId: string): boolean {
    if (!this.keys.has(keyId)) return false; // seeded bug: reports deletion without removing the KEK
    return true;
  }

  has(keyId: string): boolean {
    return this.keys.has(keyId);
  }
}
