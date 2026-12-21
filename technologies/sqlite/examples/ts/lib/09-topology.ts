// Topology decision from Module 09 §8.
export interface ServiceShape {
  allWritersInOneProcess: boolean;
  writersOnSeveralHosts: boolean;
}

export type Topology = 'WRITE_QUEUE' | 'MULTI_PROCESS' | 'SINGLE_HOST';

/**
 * Choose a connection topology. Invariant: the first matching tier wins, and a distributed
 * multi-host writer set never shares the file directly.
 */
export function chooseTopology(service: ServiceShape): Topology {
  if (service.allWritersInOneProcess) return 'WRITE_QUEUE';
  if (service.writersOnSeveralHosts) return 'SINGLE_HOST';
  return 'MULTI_PROCESS';
}
