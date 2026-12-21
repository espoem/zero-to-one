// Reference model of Module 11's build-info replay and tree-shaking policy.
// A fresh build info replays the package's extracted atoms without scanning its
// source; a stale or missing build info falls back to re-extracting the file list
// from the manifest (and fails when no fallback file list exists).
export interface BuildInfoModule {
  /** Short module / export name, e.g. 'Button' or 'Badge'. */
  exportName: string;
  atoms: string[];
  /** Other exports this module renders internally (e.g. a Checkbox using Label). */
  imports?: string[];
}

export interface BuildInfo {
  schemaVersion: number;
  fingerprint: string;
  modules: BuildInfoModule[];
}

export interface DesignSystemManifest {
  name: string;
  buildInfo?: string;
  files?: string[];
}

export interface ReplayPlan {
  mode: 'replay' | 'reextract';
  stale: boolean;
  hydratedModules: string[];
  atoms: string[];
}

/**
 * Plan which modules to hydrate from build info. With `treeshake` enabled only
 * modules reachable from the app's named imports are hydrated (transitively).
 * A missing or fingerprint-mismatched build info switches to the fallback path.
 */
export function replayBuildInfo(
  manifest: DesignSystemManifest,
  buildInfo: BuildInfo | undefined,
  appImports: readonly string[],
  options: { treeshake?: boolean; expectedFingerprint?: string } = {},
): ReplayPlan {
  const stale =
    buildInfo === undefined ||
    (options.expectedFingerprint !== undefined &&
      buildInfo.fingerprint !== options.expectedFingerprint);
  if (stale) {
    if (!manifest.files || manifest.files.length === 0) {
      throw new Error(
        `design_system_buildinfo_stale: ${manifest.name} has no manifest files to re-extract`,
      );
    }
    return { mode: 'reextract', stale: true, hydratedModules: [], atoms: [] };
  }
  const modules = buildInfo.modules;
  let selected: BuildInfoModule[];
  if (!options.treeshake) {
    selected = [...modules];
  } else {
    const byName = new Map(modules.map((mod) => [mod.exportName, mod]));
    const seen = new Set<string>();
    const queue = appImports.filter((name) => byName.has(name));
    const hydrate = (name: string): void => {
      if (seen.has(name)) return;
      const mod = byName.get(name);
      if (!mod) return;
      seen.add(name);
      for (const child of mod.imports ?? []) hydrate(child);
    };
    for (const name of queue) hydrate(name);
    selected = modules.filter((mod) => seen.has(mod.exportName));
  }
  const atoms = [...new Set(selected.flatMap((mod) => mod.atoms))].sort();
  return {
    mode: 'replay',
    stale: false,
    hydratedModules: selected.map((mod) => mod.exportName),
    atoms,
  };
}
