// Faithful copy of ComposeDagResolver from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: resolveStartupOrder always reports hasCycle false.

export interface ComposeServiceDef {
  name: string;
  profiles?: string[];
  dependsOn?: Record<string, { condition?: 'service_started' | 'service_healthy' }>;
  environment?: Record<string, string>;
}

export class ComposeDagResolver {
  public resolveStartupOrder(services: ComposeServiceDef[]): {
    order: string[];
    hasCycle: boolean;
  } {
    const graph: Map<string, string[]> = new Map();
    const inDegree: Map<string, number> = new Map();

    for (const s of services) {
      graph.set(s.name, []);
      inDegree.set(s.name, 0);
    }

    for (const s of services) {
      if (s.dependsOn) {
        for (const dep of Object.keys(s.dependsOn)) {
          if (!graph.has(dep)) {
            throw new Error(`Service '${s.name}' depends on undefined service '${dep}'`);
          }
          graph.get(dep)!.push(s.name);
          inDegree.set(s.name, (inDegree.get(s.name) ?? 0) + 1);
        }
      }
    }

    const queue: string[] = [];
    for (const [name, deg] of inDegree.entries()) {
      if (deg === 0) {
        queue.push(name);
      }
    }

    const order: string[] = [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      order.push(curr);

      for (const neighbor of graph.get(curr) ?? []) {
        const nextDeg = (inDegree.get(neighbor) ?? 1) - 1;
        inDegree.set(neighbor, nextDeg);
        if (nextDeg === 0) {
          queue.push(neighbor);
        }
      }
    }

    // Seeded bug: cycles are never reported.
    const hasCycle = false;
    return { order, hasCycle };
  }

  public filterByProfiles(
    services: ComposeServiceDef[],
    activeProfiles: string[],
  ): ComposeServiceDef[] {
    const activeSet = new Set(activeProfiles);
    return services.filter((s) => {
      if (!s.profiles || s.profiles.length === 0) {
        return true; // No profiles specified -> active in default profile
      }
      return s.profiles.some((p) => activeSet.has(p));
    });
  }

  public resolveInterpolation(
    template: string,
    sources: {
      inlineEnv?: Record<string, string>;
      processEnv?: Record<string, string>;
      dotenv?: Record<string, string>;
    },
  ): string {
    // Priority order: inlineEnv > processEnv > dotenv > default fallback syntax ${VAR:-default}
    return template.replace(
      /\$\{([a-zA-Z0-9_]+)(?::-([^}]*))?\}/g,
      (_match, varName, defaultValue) => {
        if (sources.inlineEnv && varName in sources.inlineEnv) {
          return sources.inlineEnv[varName]!;
        }
        if (sources.processEnv && varName in sources.processEnv) {
          return sources.processEnv[varName]!;
        }
        if (sources.dotenv && varName in sources.dotenv) {
          return sources.dotenv[varName]!;
        }
        return defaultValue !== undefined ? defaultValue : '';
      },
    );
  }
}
