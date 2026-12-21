// Faithful copy of MissingResourceRequestError and calculateHpaDesiredReplicas from
// technologies/kubernetes/examples/ts/lib/kubernetes-model.ts with one seeded bug:
// the minReplicas lower clamp is inverted with Math.min(min, ...), allowing a recommendation below minReplicas.
export class MissingResourceRequestError extends Error {
  readonly resourceName: string;

  constructor(resourceName: string) {
    super(
      `HPA cannot compute target utilization: resource ${resourceName} request is not configured on pod containers`,
    );
    this.name = 'MissingResourceRequestError';
    this.resourceName = resourceName;
  }
}

export function calculateHpaDesiredReplicas(options: {
  currentReplicas: number;
  currentMetricValue: number;
  targetMetricValue: number;
  minReplicas?: number;
  maxReplicas?: number;
  podHasRequest: boolean;
}): number {
  if (!options.podHasRequest) {
    throw new MissingResourceRequestError('cpu');
  }

  if (options.currentMetricValue === 0 && (options.minReplicas ?? 1) === 0) {
    return 0;
  }

  const rawDesired = Math.ceil(
    options.currentReplicas * (options.currentMetricValue / options.targetMetricValue),
  );
  const min = options.minReplicas ?? 1;
  const max = options.maxReplicas ?? 10;

  // Seeded bug: inverted clamp uses Math.min(min, ...), so the recommended value can fall below minReplicas.
  return Math.min(min, Math.min(max, rawDesired));
}
