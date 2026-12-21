// Faithful copy of evaluateRolloutStep from
// technologies/argocd/examples/ts/lib/argocd-model.ts with one seeded bug:
// a Failed analysis no longer aborts; it keeps the current weight and reports Progressing.
export function evaluateRolloutStep(
  currentWeight: number,
  stepWeight: number,
  analysisStatus: 'Successful' | 'Running' | 'Failed',
): { nextWeight: number; status: 'Progressing' | 'Promoted' | 'Aborted' } {
  if (analysisStatus === 'Failed') {
    // Seeded bug: returns Progressing at currentWeight instead of Aborted at 0.
    return { nextWeight: currentWeight, status: 'Progressing' };
  }
  if (analysisStatus === 'Running') {
    return { nextWeight: currentWeight, status: 'Progressing' };
  }
  return { nextWeight: stepWeight, status: stepWeight === 100 ? 'Promoted' : 'Progressing' };
}
