// Seeded-bug spec: simulateMergeTrainCascade retains the failed car, so mergeTrainCascadeConsistent must fail (exit 12).
// Bounds: initial train of 3 cars (mrIds 1, 2, 3), failure car index 0|1|2, sequential ejections until empty (at most 3 steps).
// Unmodeled: concurrent MR additions, flaky retry policies, speculative pipeline cancellation, and >3 cars.
// Implementation: technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts (simulateMergeTrainCascade).
import {
  simulateMergeTrainCascade,
  type MergeTrainCar,
} from './mutants/merge-train-cascade-bug.ts';

let train: MergeTrainCar[] = [
  { mrId: 1, targetBranch: 'main', sourceBranch: 'f1', commitSha: 's1', status: 'passed' },
  { mrId: 2, targetBranch: 'main', sourceBranch: 'f2', commitSha: 's2', status: 'running' },
  { mrId: 3, targetBranch: 'main', sourceBranch: 'f3', commitSha: 's3', status: 'running' },
];
let ejectedCount = 0;
let violation = false;

export const ejectAt = (idx: 0 | 1 | 2) => {
  if (idx >= train.length) return;
  const before = [...train];
  const out = simulateMergeTrainCascade(train, idx);
  if (out.ejectedCar.mrId !== before[idx]!.mrId || out.ejectedCar.status !== 'failed') {
    violation = true;
  }
  if (out.survivingCars.length !== before.length - 1) violation = true;
  if (out.rebasedCars.length !== before.length - idx - 1) violation = true;
  for (let i = 0; i < idx; i += 1) {
    if (
      out.survivingCars[i]?.mrId !== before[i]!.mrId ||
      out.survivingCars[i]?.status !== before[i]!.status
    ) {
      violation = true;
    }
  }
  for (let i = 0; i < out.rebasedCars.length; i += 1) {
    const car = out.rebasedCars[i]!;
    if (car.status !== 'running' || car.mrId !== before[idx + 1 + i]!.mrId) {
      violation = true;
    }
    if (out.survivingCars[idx + i]?.mrId !== car.mrId) violation = true;
  }
  for (const s of out.survivingCars) {
    if (s.mrId === out.ejectedCar.mrId) violation = true;
  }
  train = out.survivingCars;
  ejectedCount += 1;
};

// Invariant: [Module 05 §5](../../../../modules/05-testing-quality-gates-and-merge-trains.md#5-merge-trains-concurrency-and-merge-request-approval-policies)
// Ejecting a failing car removes only that car with status='failed', preserves earlier cars
// verbatim, marks every trailing car for rerun ('running'), and shrinks train length by 1.
export const mergeTrainCascadeConsistent = (): boolean => {
  if (violation) return false;
  return train.length + ejectedCount === 3;
};
