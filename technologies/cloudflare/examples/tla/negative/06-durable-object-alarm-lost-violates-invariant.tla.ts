// Seeded-bug spec: a failed alarm is forgotten (exit 12).
// Bounds: alarm timestamps 0|1|2, clock readings 0|1|2, at most 4 actions that set, delete or run the alarm.
// Unmodeled: a handler that sets or deletes the alarm, the exponential backoff and the limit of retries, wall-clock scheduling precision, eviction between set and fire, and persistence layout.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (DurableObjectActor).
import { DurableObjectActor } from './mutants/06-durable-object-alarm-lost-bug.ts';

let actor = new DurableObjectActor('alarm');
let steps = 0;
let firedCount = 0;
let violation = false;

export const scheduleAlarm = (at: 0 | 1 | 2) => {
  if (steps >= 4) return;
  actor.setAlarm(at);
  steps += 1;
};

export const deleteAlarm = () => {
  if (steps >= 4) return;
  actor.deleteAlarm();
  if (actor.getAlarm() !== null) violation = true;
  steps += 1;
};

export const runAlarm = async (now: 0 | 1 | 2) => {
  if (steps >= 4) return;
  const dueAt = actor.getAlarm();
  const before = firedCount;
  const ran = await actor.runScheduledAlarm(now, async () => {
    firedCount += 1;
  });
  const shouldRun = dueAt !== null && now >= dueAt;
  if (ran !== shouldRun) violation = true;
  if (ran && firedCount !== before + 1) violation = true;
  if (!ran && firedCount !== before) violation = true;
  if (ran && actor.getAlarm() !== null) violation = true;
  if (actor.getAlarm() !== null && actor.getAlarm() !== dueAt) violation = true;
  steps += 1;
};

export const runFailingAlarm = async (now: 0 | 1 | 2) => {
  if (steps >= 4) return;
  const dueAt = actor.getAlarm();
  let threw = false;
  try {
    await actor.runScheduledAlarm(now, async () => {
      throw new Error('handler failed');
    });
  } catch {
    threw = true;
  }
  if (threw !== (dueAt !== null && now >= dueAt)) violation = true;
  if (actor.getAlarm() !== dueAt) violation = true;
  steps += 1;
};

// Invariant: [Module 06 §4](../../../modules/06-durable-objects-and-actor-model.md#4-scheduled-alarms-and-lifecycle-management) — an alarm handler runs only when the clock has reached the scheduled timestamp and the pending alarm is cleared after a successful run and stays for a retry after a failed one.
export const alarmFiresOnlyWhenDue = (): boolean => !violation;
