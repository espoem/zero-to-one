// Faithful copy of MergeTrainCar and simulateMergeTrainCascade from
// technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts with one seeded bug:
// failing car is pushed into survivingCars instead of being ejected.
export interface MergeTrainCar {
  mrId: number;
  targetBranch: string;
  sourceBranch: string;
  commitSha: string;
  status: 'running' | 'passed' | 'failed' | 'dropped';
}

export function simulateMergeTrainCascade(
  train: MergeTrainCar[],
  failureCarIndex: number,
): {
  survivingCars: MergeTrainCar[];
  ejectedCar: MergeTrainCar;
  rebasedCars: MergeTrainCar[];
} {
  if (failureCarIndex < 0 || failureCarIndex >= train.length) {
    throw new Error('Invalid failure index in train');
  }

  const ejectedCar = { ...train[failureCarIndex]!, status: 'failed' as const };
  const survivingCars: MergeTrainCar[] = [];
  const rebasedCars: MergeTrainCar[] = [];

  for (let i = 0; i < train.length; i++) {
    if (i < failureCarIndex) {
      survivingCars.push({ ...train[i]! });
    } else if (i === failureCarIndex) {
      // Seeded bug: failed car stays in survivingCars.
      survivingCars.push(ejectedCar);
    } else {
      const car = { ...train[i]!, status: 'running' as const };
      rebasedCars.push(car);
      survivingCars.push(car);
    }
  }

  return {
    survivingCars,
    ejectedCar,
    rebasedCars,
  };
}
