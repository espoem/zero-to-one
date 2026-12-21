// Faithful copy of AppProject and validateAppProjectAccess from
// technologies/argocd/examples/ts/lib/argocd-model.ts with one seeded bug:
// the final boundary check uses || instead of &&, admitting a forbidden repository when the destination matches.
export interface AppProject {
  name: string;
  description: string;
  sourceRepos: string[];
  destinations: Array<{ server: string; namespace: string }>;
  clusterResourceWhitelist?: Array<{ group: string; kind: string }>;
  namespaceResourceBlacklist?: Array<{ group: string; kind: string }>;
}

export function validateAppProjectAccess(
  project: AppProject,
  targetRepo: string,
  destServer: string,
  destNamespace: string,
): boolean {
  const repoAllowed = project.sourceRepos.some((r) => {
    if (r === '*') return true;
    if (r.endsWith('*')) return targetRepo.startsWith(r.slice(0, -1));
    return r === targetRepo;
  });

  const destAllowed = project.destinations.some((d) => {
    const serverMatch = d.server === '*' || d.server === destServer;
    const nsMatch =
      d.namespace === '*' ||
      (d.namespace.endsWith('*')
        ? destNamespace.startsWith(d.namespace.slice(0, -1))
        : d.namespace === destNamespace);
    return serverMatch && nsMatch;
  });

  // Seeded bug: logical OR instead of AND.
  return repoAllowed || destAllowed;
}
