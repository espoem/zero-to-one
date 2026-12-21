/**
 * Module 07 — transaction, staged-write and optimistic-overlay model.
 *
 * Committed state is visible outside an open transaction. While a transaction
 * is open:
 * - plain writes are staged and held (authoritative view inside the action);
 * - optimistic writes land in an overlay shown by display reads;
 * - neither commits until the transaction settles successfully;
 * - failure discards both the staged writes and the overlay.
 */

export class TransactionRunner {
  committed = 0;
  hasStaged = false;
  staged = 0;
  hasOverlay = false;
  overlay = 0;
  open = false;
  settleCount = 0;

  begin(): void {
    if (this.open) return;
    this.open = true;
    this.hasStaged = false;
    this.hasOverlay = false;
  }

  writePlain(value: number): void {
    if (!this.open) return;
    this.staged = value;
    this.hasStaged = true;
  }

  writeOptimistic(value: number): void {
    if (!this.open) return;
    this.overlay = value;
    this.hasOverlay = true;
  }

  settle(ok: boolean): void {
    if (!this.open) return;
    if (ok) {
      if (this.hasOverlay) this.committed = this.overlay;
      else if (this.hasStaged) this.committed = this.staged;
    }
    this.hasStaged = false;
    this.hasOverlay = false;
    this.open = false;
    this.settleCount += 1;
  }

  display(): number {
    return this.open && this.hasOverlay ? this.overlay : this.committed;
  }

  authoritative(): number {
    return this.open && this.hasStaged ? this.staged : this.committed;
  }

  isPending(): boolean {
    return this.open && this.hasStaged;
  }
}
