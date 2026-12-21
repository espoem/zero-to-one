// Faithful copy of calculateDrift from
// technologies/argocd/examples/ts/lib/argocd-model.ts with one seeded bug:
// ignorePaths is never applied, so ignored fields remain in the compared manifests.
export function calculateDrift(
  desired: any,
  live: any,
  ignorePaths: string[],
): { isOutOfSync: boolean; diff: any } {
  const cleanDesired = JSON.parse(JSON.stringify(desired));
  const cleanLive = JSON.parse(JSON.stringify(live));

  for (const path of ignorePaths.filter(() => false)) {
    const parts = path.split('/').filter(Boolean);
    let dObj = cleanDesired;
    let lObj = cleanLive;
    for (let i = 0; i < parts.length - 1; i++) {
      if (dObj) dObj = dObj[parts[i]];
      if (lObj) lObj = lObj[parts[i]];
    }
    if (parts.length > 0) {
      const last = parts[parts.length - 1];
      if (dObj) delete dObj[last];
      if (lObj) delete lObj[last];
    }
  }

  const isOutOfSync = JSON.stringify(cleanDesired) !== JSON.stringify(cleanLive);
  return { isOutOfSync, diff: { desired: cleanDesired, live: cleanLive } };
}
