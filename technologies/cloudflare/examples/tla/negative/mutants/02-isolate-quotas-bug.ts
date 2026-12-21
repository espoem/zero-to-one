// Mutant: raises the memory guard by 4 bytes instead of enforcing maxMemoryBytes, so allocation can exceed the quota.
import { IsolateLimitExceededError, type IsolateLimits } from '../../../lib/edge-models.ts';

export class IsolateExecutionHarness {
  public readonly limits: IsolateLimits;
  private allocatedBytes = 0;
  private cpuTimeMs = 0;

  constructor(limits: IsolateLimits = { maxMemoryBytes: 128 * 1024 * 1024, maxCpuTimeMs: 10 }) {
    this.limits = limits;
  }

  allocate(bytes: number): void {
    if (this.allocatedBytes + bytes > this.limits.maxMemoryBytes + 4) {
      throw new IsolateLimitExceededError(
        `Memory limit of ${this.limits.maxMemoryBytes / (1024 * 1024)} MB exceeded`,
      );
    }
    this.allocatedBytes += bytes;
  }

  free(bytes: number): void {
    this.allocatedBytes = Math.max(0, this.allocatedBytes - bytes);
  }

  consumeCpu(ms: number): void {
    if (this.cpuTimeMs + ms > this.limits.maxCpuTimeMs) {
      throw new IsolateLimitExceededError(
        `CPU-time limit of ${this.limits.maxCpuTimeMs} ms exceeded`,
      );
    }
    this.cpuTimeMs += ms;
  }

  getMetrics() {
    return {
      allocatedBytes: this.allocatedBytes,
      cpuTimeMs: this.cpuTimeMs,
    };
  }
}
