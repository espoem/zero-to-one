// Faithful copy of RemoteMarkerCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: replicateToReplica() clears the remote marker on lagging deliveries.

export class RemoteMarkerCache<V> {
  private readonly local = new Map<string, V>();
  private readonly markers = new Set<string>();
  private readonly master = new Map<string, V>();
  private readonly masterVersion = new Map<string, number>();
  private readonly masterHistory = new Map<string, Map<number, V>>();
  private readonly replica = new Map<string, V>();
  private readonly replicaVersion = new Map<string, number>();
  private readonly sameValue: (left: V, right: V) => boolean;
  private readonly cloneValue: (value: V) => V;

  /**
   * Value comparisons default to Object.is and values are retained by reference.
   * For mutable structured values, pass a value comparator and a clone function
   * (for example `structuredClone`) so recorded history and reads are snapshots.
   */
  constructor(
    sameValue: (left: V, right: V) => boolean = Object.is,
    cloneValue: (value: V) => V = (value) => value,
  ) {
    this.sameValue = sameValue;
    this.cloneValue = cloneValue;
  }

  /** Write in the master region; returns the new master version for this key. */
  updateInMaster(key: string, value: V): number {
    const version = (this.masterVersion.get(key) ?? 0) + 1;
    this.markers.add(key);
    this.master.set(key, this.cloneValue(value));
    this.masterVersion.set(key, version);
    let history = this.masterHistory.get(key);
    if (history === undefined) {
      history = new Map<number, V>();
      this.masterHistory.set(key, history);
    }
    history.set(version, this.cloneValue(value));
    this.local.delete(key);
    return version;
  }

  /**
   * Replicate a versioned value to the local region. Each master version
   * records the value written at that version; a delivery at version >= 1 must
   * match the recorded value or it throws without changing stored state.
   * Version 0 before any master write seeds the initial replica state. Only a
   * current-version delivery with a matching value clears the marker and
   * returns true; a lagging delivery returns false and keeps the marker.
   */
  replicateToReplica(key: string, value: V, version: number): boolean {
    const currentMaster = this.masterVersion.get(key) ?? 0;
    if (!Number.isInteger(version) || version < 0) {
      throw new RangeError('replica version must be a non-negative integer');
    }
    if (version > currentMaster) {
      throw new RangeError('replica version cannot exceed the master version');
    }
    const currentReplica = this.replicaVersion.get(key) ?? -1;
    if (version < currentReplica) return false;
    if (version === currentReplica) {
      if (!this.sameValue(this.replica.get(key) as V, value)) {
        throw new RangeError('conflicting replica value for an already delivered version');
      }
      return version === currentMaster;
    }
    if (version >= 1) {
      const history = this.masterHistory.get(key);
      if (history === undefined || !history.has(version)) {
        throw new RangeError('no master value recorded for this replica version');
      }
      if (!this.sameValue(history.get(version) as V, value)) {
        throw new RangeError('replica value does not match the master value at this version');
      }
    }
    const caughtUp = version === currentMaster;
    this.replica.set(key, this.cloneValue(value));
    this.replicaVersion.set(key, version);
    // Seeded bug: clears the remote marker even for a lagging replica delivery.
    this.markers.delete(key);
    this.local.delete(key);
    return caughtUp;
  }

  read(key: string): { value: V | undefined; routedToMaster: boolean } {
    if (this.local.has(key)) {
      return { value: this.cloneValue(this.local.get(key) as V), routedToMaster: false };
    }
    if (this.markers.has(key)) {
      return { value: this.cloneValue(this.master.get(key) as V), routedToMaster: true };
    }
    const replicaValue = this.replica.get(key);
    if (replicaValue !== undefined) {
      this.local.set(key, this.cloneValue(replicaValue));
    }
    return {
      value: replicaValue === undefined ? undefined : this.cloneValue(replicaValue),
      routedToMaster: false,
    };
  }
}
