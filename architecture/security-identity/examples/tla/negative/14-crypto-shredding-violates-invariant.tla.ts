// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 1 user key id ('user_kek_bob_404'), 1 create/delete lifecycle, at most 2 steps.
// Unmodeled: AES-256-GCM DEK wrapping, ciphertext storage replication, and key-backup/restore policy.
import { KeyLifecycle } from './mutants/14-envelope-keeps-key-after-delete.ts';

let kmsKeys = new KeyLifecycle();
let phase = 0;
let keyDestroyed = false;
let aliveAfterDelete = true;

export function provisionUserKey(): void {
  if (phase !== 0) return;
  kmsKeys.create('user_kek_bob_404');
  phase = 1;
}

export function shredUserKey(): void {
  if (phase !== 1) return;
  keyDestroyed = kmsKeys.delete('user_kek_bob_404');
  aliveAfterDelete = kmsKeys.has('user_kek_bob_404');
  phase = 2;
}

// Invariant: [Module 14 §5](../../../modules/14-expert-topics.md#5-privacy-engineering--cryptographic-erasure-crypto-shredding)
// The KEK is present after provisioning; deleting it removes it from the lifecycle registry so
// no later wrap or unwrap can resolve the destroyed key.
export function keyDestroyedIrreversibly(): boolean {
  if (phase === 0) return !kmsKeys.has('user_kek_bob_404');
  if (phase === 1) return kmsKeys.has('user_kek_bob_404');
  if (!keyDestroyed) return false;
  return !aliveAfterDelete && !kmsKeys.has('user_kek_bob_404');
}
