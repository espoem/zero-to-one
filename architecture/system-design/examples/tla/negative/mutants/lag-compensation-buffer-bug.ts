// Faithful copy of LagCompensationBuffer from architecture/system-design/examples/lib/authoritative-netcode.ts
// with one seeded bug: positionAt() excludes snapshots exactly at shotTimeMs.
import type { WorldSnapshot } from '../../../lib/authoritative-netcode.ts';

export class LagCompensationBuffer {
  private readonly snapshots: WorldSnapshot[] = [];

  record(snapshot: WorldSnapshot): void {
    this.snapshots.push(snapshot);
    this.snapshots.sort((left, right) => left.timeMs - right.timeMs);
  }

  /** Reconstruct the latest authoritative state at or before `shotTimeMs`. */
  positionAt(playerId: string, shotTimeMs: number): { x: number; y: number } | undefined {
    let match: WorldSnapshot | undefined;
    for (const snapshot of this.snapshots) {
      if (snapshot.timeMs >= shotTimeMs) continue; // Seeded bug: strictly-before instead of at-or-before.
      if (match === undefined || snapshot.timeMs > match.timeMs) match = snapshot;
    }
    const state = match?.players.get(playerId);
    return state === undefined ? undefined : { x: state.x, y: state.y };
  }
}
