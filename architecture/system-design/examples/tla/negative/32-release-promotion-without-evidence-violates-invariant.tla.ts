// Seeded-bug spec: promote ignores the evidence, so productionHasEvidence must fail (exit 12).
// Bounds: two releases (a works with schema 1-2, b with schema 2-3), schema 1 to 4, at most 7 steps.
// Unmodeled: the time in which two releases run side by side, a failed migration, and evidence that expires.
// Implementation: architecture/system-design/examples/lib/32-release-promotion.ts (ReleaseTrack).
import { ReleaseTrack } from './mutants/release-promotion-without-evidence.ts';

let track = new ReleaseTrack([
  { digest: 'a', oldestSchema: 1, newestSchema: 2 },
  { digest: 'b', oldestSchema: 2, newestSchema: 3 },
]);
let steps = 0;

export const recordPass = (digest: 'a' | 'b') => {
  if (steps >= 7) return;
  track.recordPass(digest);
  steps += 1;
};

export const promote = (digest: 'a' | 'b') => {
  if (steps >= 7) return;
  track.promote(digest);
  steps += 1;
};

export const migrate = () => {
  if (steps >= 7 || track.schema >= 4) return;
  track.migrate();
  steps += 1;
};

// Invariant: [Module 32 §2.2](../../../modules/32-delivery-incidents-and-causes.md#22-two-rules-for-production)
// Production runs only a digest that passed its own checks in staging.
export const productionHasEvidence = (): boolean =>
  track.production === undefined || track.hasEvidence(track.production);

// Invariant: [Module 32 §2.2](../../../modules/32-delivery-incidents-and-causes.md#22-two-rules-for-production)
// The release in production always works with the current schema.
export const productionWorksWithSchema = (): boolean =>
  track.production === undefined || track.worksWithSchema(track.production);
