// Faithful copy of MemoryCgroupController from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: allocate accepts allocations above limitBytes without incrementing oomKills.

export interface CgroupV2Node {
  path: string;
  controllers: Set<string>;
  subtreeControl: Set<string>;
  procs: Set<number>;
  children: Map<string, CgroupV2Node>;
}

export function createCgroupV2Tree(): CgroupV2Node {
  return {
    path: '/',
    controllers: new Set(['cpu', 'memory', 'io', 'pids', 'cpuset']),
    subtreeControl: new Set(),
    procs: new Set(),
    children: new Map(),
  };
}

export function enableSubtreeController(
  parent: CgroupV2Node,
  controller: string,
): { success: boolean; error?: string } {
  if (!parent.controllers.has(controller)) {
    return {
      success: false,
      error: `Controller '${controller}' is not available in parent controllers`,
    };
  }

  // cgroups v2 "no internal processes" constraint:
  // Non-root parent cannot have processes in cgroup.procs if enabling subtree_control!
  if (parent.path !== '/' && parent.procs.size > 0) {
    return {
      success: false,
      error: `EBUSY: cgroup v2 internal process constraint violated; parent '${parent.path}' contains active processes`,
    };
  }

  parent.subtreeControl.add(controller);
  return { success: true };
}

export interface CpuMaxConfig {
  quota: number | 'max';
  period: number; // microseconds (typically 100,000)
}

export function parseCpuMax(content: string): CpuMaxConfig {
  const parts = content.trim().split(/\s+/);
  if (parts.length < 2) {
    throw new Error(`Invalid cpu.max format: '${content}'`);
  }
  const quota = parts[0] === 'max' ? 'max' : parseInt(parts[0]!, 10);
  const period = parseInt(parts[1]!, 10);
  return { quota, period };
}

export function calculateEffectiveCores(config: CpuMaxConfig): number {
  if (config.quota === 'max') {
    return Number.POSITIVE_INFINITY;
  }
  return config.quota / config.period;
}

export interface CpuThrottleResult {
  periods: number;
  throttledPeriods: number;
  throttledTimeUs: number;
  throttled: boolean;
}

export function evaluateCpuThrottling(
  config: CpuMaxConfig,
  requestedComputeUs: number,
): CpuThrottleResult {
  if (config.quota === 'max') {
    return { periods: 1, throttledPeriods: 0, throttledTimeUs: 0, throttled: false };
  }

  const periodsNeeded = Math.ceil(requestedComputeUs / config.quota);
  const throttledPeriods = Math.max(0, periodsNeeded - 1);
  const throttledTimeUs = throttledPeriods * config.period;

  return {
    periods: periodsNeeded,
    throttledPeriods,
    throttledTimeUs,
    throttled: throttledPeriods > 0,
  };
}

export interface MemoryAccounting {
  limitBytes: number;
  currentBytes: number;
  oomKills: number;
  oomKilled: boolean;
  exitCode: number;
}

export class MemoryCgroupController {
  public limitBytes: number;
  public currentBytes = 0;
  public oomKills = 0;

  constructor(limitBytes: number) {
    this.limitBytes = limitBytes;
  }

  public allocate(bytes: number): { success: boolean; oomKilled: boolean; exitCode: number } {
    // Seeded bug: over-limit allocation succeeds instead of triggering OOM.
    this.currentBytes += bytes;
    return { success: true, oomKilled: false, exitCode: 0 };
  }

  public free(bytes: number): void {
    this.currentBytes = Math.max(0, this.currentBytes - bytes);
  }
}
