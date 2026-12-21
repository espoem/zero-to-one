// Faithful copy of IdemState and IdempotencyStore from technologies/redis/examples/ts/lib/coordination.ts
// with one seeded bug: reusing a key with a different request fingerprint is not detected as a conflict.
export type IdemState =
  | { status: 'processing' }
  | { status: 'done'; result: string; fingerprint: string };

export class IdempotencyStore {
  readonly m = new Map<string, IdemState & { fp?: string }>();
  /** Returns 'proceed', 'in-progress', a stored result, or a conflict for a reused key with a different body. */
  begin(
    key: string,
    fingerprint: string,
  ): 'proceed' | 'in-progress' | 'conflict' | { replay: string } {
    const cur = this.m.get(key);
    if (!cur) {
      this.m.set(key, { status: 'processing', fp: fingerprint }); // SET … NX
      return 'proceed';
    }
    // seeded bug: fingerprint mismatch is ignored
    if (cur.status === 'processing') return 'in-progress';
    return { replay: cur.result };
  }
  complete(key: string, fingerprint: string, result: string): void {
    this.m.set(key, { status: 'done', result, fingerprint, fp: fingerprint });
  }
  /** On failure, release the claim so a retry can proceed (DEL, owner-checked in real code). */
  abort(key: string): void {
    this.m.delete(key);
  }
}
