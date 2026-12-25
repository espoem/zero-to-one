// Seeded-bug spec: the mutant differs in that a new format ignores the members that are stopped (exit 12).
// Bounds: three members, versions 0..2, data formats 0..2; every order of stops, starts and changes of the format. Unmodeled: elections, crashes, the time that a member needs to catch up.
// Implementation: technologies/mongodb/examples/lib/13-rolling-upgrade.ts (RollingUpgrade).
import { RollingUpgradeBug as RollingUpgrade } from './mutants/13-rolling-upgrade-only-running.ts';

type Id = 0 | 1 | 2;

let set = new RollingUpgrade(3, 1);

export const stop = (id: Id) => {
  set.stop(id);
};

export const start = (id: Id, version: 0 | 1 | 2) => {
  set.start(id, version);
};

export const setFormat = (format: 0 | 1 | 2) => {
  set.setFormat(format);
};

// Invariant: [Module 13 §4](../../../modules/13-operations-backup-and-versions.md#4-a-new-version) — more than half of the members are running.
export const majorityRuns = (): boolean =>
  set.members.filter((server) => server.running).length >= 2;

// Invariant: [Module 13 §4](../../../modules/13-operations-backup-and-versions.md#4-a-new-version) — every member can read the data, also after its next start.
export const everyMemberReadsTheData = (): boolean =>
  set.members.every(({ version }) => set.format === version || set.format === version - 1);
