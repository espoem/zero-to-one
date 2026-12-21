export interface DnsFailoverTimeline {
  detectionSeconds: number;
  configuredTtlSeconds: number;
  jvmDnsCacheSeconds: number;
}

export function calculateMaximumClientStaleWindow(config: DnsFailoverTimeline): number {
  const effectiveCache = Math.max(config.configuredTtlSeconds, config.jvmDnsCacheSeconds);
  return config.detectionSeconds + effectiveCache;
}
