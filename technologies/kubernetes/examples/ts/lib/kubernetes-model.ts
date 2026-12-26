// Kubernetes Domain Model and Simulation Primitives
// Implements verified models of Kubernetes v1.37 semantics, control-plane internals,
// kubelet cgroup v2/QoS behavior, scheduler pipeline, networking, Gateway API, and security gates.

// ============================================================================
// 1. Core Object Model & Metadata
// ============================================================================

export interface ObjectMeta {
  name: string;
  namespace?: string;
  uid?: string;
  resourceVersion?: string;
  generation?: number;
  creationTimestamp?: string;
  deletionTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: OwnerReference[];
  finalizers?: string[];
  managedFields?: ManagedFieldEntry[];
}

export interface OwnerReference {
  apiVersion: string;
  kind: string;
  name: string;
  uid: string;
  controller?: boolean;
  blockOwnerDeletion?: boolean;
}

export interface ManagedFieldEntry {
  manager: string;
  operation: 'Apply' | 'Update';
  apiVersion: string;
  time?: string;
  fieldsV1: Record<string, any>;
  subresource?: string;
}

export interface K8sObject<TSpec = any, TStatus = any> {
  apiVersion: string;
  kind: string;
  metadata: ObjectMeta;
  spec?: TSpec;
  status?: TStatus;
}

// ============================================================================
// 2. Server-Side Apply vs Client-Side Apply
// ============================================================================

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      i + 1 < value.length &&
      value.charCodeAt(i + 1) >= 0xdc00 &&
      value.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export const ANNOTATION_SIZE_LIMIT_BYTES = 256 * 1024; // 262,144 bytes
export const LAST_APPLIED_CONFIG_ANNOTATION = 'kubectl.kubernetes.io/last-applied-configuration';

export interface FieldConflict {
  fieldPath: string;
  currentManager: string;
  existingValue: any;
  attemptedValue: any;
}

export class MetadataAnnotationsTooLongError extends Error {
  constructor(size: number) {
    super(
      `metadata.annotations too long: size ${size} bytes exceeds maximum limit of ${ANNOTATION_SIZE_LIMIT_BYTES} bytes`,
    );
    this.name = 'MetadataAnnotationsTooLongError';
  }
}

export class FieldOwnershipConflictError extends Error {
  readonly conflicts: FieldConflict[];

  constructor(conflicts: FieldConflict[]) {
    super(
      `Apply failed due to ${conflicts.length} field ownership conflict(s): ${conflicts.map((c) => `${c.fieldPath} owned by ${c.currentManager}`).join(', ')}`,
    );
    this.name = 'FieldOwnershipConflictError';
    this.conflicts = conflicts;
  }
}

/**
 * Simulates Client-Side Apply (`kubectl apply`).
 * Serializes the manifest into `kubectl.kubernetes.io/last-applied-configuration`.
 * Fails if manifest serialized exceeds 256KB annotation limit.
 */
export function applyClientSide<T extends K8sObject>(existing: T | null, manifest: T): T {
  const serialized = JSON.stringify(manifest);
  const byteLength = utf8ByteLength(serialized);

  if (byteLength > ANNOTATION_SIZE_LIMIT_BYTES) {
    throw new MetadataAnnotationsTooLongError(byteLength);
  }

  const annotations = { ...existing?.metadata.annotations, ...manifest.metadata.annotations };
  annotations[LAST_APPLIED_CONFIG_ANNOTATION] = serialized;

  const merged: T = {
    ...existing,
    ...manifest,
    metadata: {
      ...existing?.metadata,
      ...manifest.metadata,
      annotations,
      generation: (existing?.metadata.generation ?? 0) + 1,
      resourceVersion: String((existing?.metadata.generation ?? 0) + 1),
    },
  };

  return merged;
}

/**
 * Simulates Server-Side Apply (SSA) with field manager tracking and conflict detection.
 */
export function applyServerSide<T extends K8sObject>(
  existing: T | null,
  patch: T,
  fieldManager: string,
  options: { force?: boolean } = {},
): T {
  const currentManagedFields: ManagedFieldEntry[] = existing?.metadata.managedFields
    ? [...existing.metadata.managedFields]
    : [];
  const patchFields = extractFlatFields(patch.spec ?? {});

  const conflicts: FieldConflict[] = [];

  // Check for ownership conflicts across existing managers
  if (!options.force && existing && existing.spec) {
    for (const [path, newValue] of Object.entries(patchFields)) {
      for (const entry of currentManagedFields) {
        if (entry.manager !== fieldManager && entry.fieldsV1 && path in entry.fieldsV1) {
          const existingValue = entry.fieldsV1[path];
          if (JSON.stringify(existingValue) !== JSON.stringify(newValue)) {
            conflicts.push({
              fieldPath: `spec.${path}`,
              currentManager: entry.manager,
              existingValue,
              attemptedValue: newValue,
            });
          }
        }
      }
    }
  }

  if (conflicts.length > 0) {
    throw new FieldOwnershipConflictError(conflicts);
  }

  // Update or take over field ownership
  const updatedManagedFields = currentManagedFields.filter((entry) => {
    if (options.force && entry.manager !== fieldManager) {
      // Strip taken-over fields from other managers
      for (const path of Object.keys(patchFields)) {
        delete entry.fieldsV1[path];
      }
      return Object.keys(entry.fieldsV1).length > 0;
    }
    return entry.manager !== fieldManager;
  });

  updatedManagedFields.push({
    manager: fieldManager,
    operation: 'Apply',
    apiVersion: patch.apiVersion,
    time: '1970-01-01T00:00:00.000Z',
    fieldsV1: patchFields,
  });

  const mergedSpec = { ...existing?.spec, ...patch.spec };

  const result = {
    apiVersion: patch.apiVersion,
    kind: patch.kind,
    metadata: {
      ...existing?.metadata,
      ...patch.metadata,
      generation: (existing?.metadata.generation ?? 0) + 1,
      resourceVersion: String((existing?.metadata.generation ?? 0) + 1),
      managedFields: updatedManagedFields,
    },
    spec: mergedSpec,
    status: existing?.status,
  } as unknown as T;

  return result;
}

function extractFlatFields(obj: Record<string, any>, prefix = ''): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, extractFlatFields(value, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

// ============================================================================
// 3. Control Plane Pipeline, Webhooks, Informer & etcd MVCC
// ============================================================================

export interface AdmissionWebhookConfig {
  name: string;
  type: 'mutating' | 'validating';
  failurePolicy: 'Fail' | 'Ignore';
  isHealthy: boolean;
  mutateFn?: (obj: any) => any;
  validateFn?: (obj: any) => { allowed: boolean; message?: string };
}

export interface PipelineResult {
  allowed: boolean;
  stage: 'authn' | 'authz' | 'mutating' | 'schema' | 'validating' | 'etcd';
  object?: any;
  statusCode: number;
  message?: string;
}

export function executeAdmissionPipeline(
  object: K8sObject,
  options: {
    authenticated: boolean;
    authorized: boolean;
    webhooks?: AdmissionWebhookConfig[];
    schemaValid: boolean;
  },
): PipelineResult {
  if (!options.authenticated) {
    return { allowed: false, stage: 'authn', statusCode: 401, message: 'Unauthorized' };
  }

  if (!options.authorized) {
    return { allowed: false, stage: 'authz', statusCode: 403, message: 'Forbidden by RBAC' };
  }

  let currentObj = JSON.parse(JSON.stringify(object));

  // Mutating Webhooks
  const mutatingWebhooks = options.webhooks?.filter((w) => w.type === 'mutating') ?? [];
  for (const webhook of mutatingWebhooks) {
    if (!webhook.isHealthy) {
      if (webhook.failurePolicy === 'Fail') {
        return {
          allowed: false,
          stage: 'mutating',
          statusCode: 500,
          message: `Mutating webhook ${webhook.name} failed and failurePolicy is Fail (admission deadlock)`,
        };
      }
      continue; // Ignore
    }
    if (webhook.mutateFn) {
      currentObj = webhook.mutateFn(currentObj);
    }
  }

  // Schema Validation
  if (!options.schemaValid) {
    return {
      allowed: false,
      stage: 'schema',
      statusCode: 422,
      message: 'Schema validation failed: structural violations',
    };
  }

  // Validating Webhooks
  const validatingWebhooks = options.webhooks?.filter((w) => w.type === 'validating') ?? [];
  for (const webhook of validatingWebhooks) {
    if (!webhook.isHealthy) {
      if (webhook.failurePolicy === 'Fail') {
        return {
          allowed: false,
          stage: 'validating',
          statusCode: 500,
          message: `Validating webhook ${webhook.name} failed and failurePolicy is Fail`,
        };
      }
      continue; // Ignore
    }
    if (webhook.validateFn) {
      const v = webhook.validateFn(currentObj);
      if (!v.allowed) {
        return {
          allowed: false,
          stage: 'validating',
          statusCode: 403,
          message: v.message ?? `Rejected by validating webhook ${webhook.name}`,
        };
      }
    }
  }

  return { allowed: true, stage: 'etcd', statusCode: 201, object: currentObj };
}

export interface WatchBookmark {
  type: 'BOOKMARK';
  resourceVersion: string;
}

export class InformerCache<T extends K8sObject> {
  private cache = new Map<string, T>();
  public currentResourceVersion = 0;

  constructor(initialObjects: T[] = []) {
    for (const obj of initialObjects) {
      const key = `${obj.metadata.namespace ?? 'default'}/${obj.metadata.name}`;
      this.cache.set(key, obj);
    }
  }

  get(namespace: string, name: string): T | undefined {
    return this.cache.get(`${namespace}/${name}`);
  }

  handleBookmark(bookmark: WatchBookmark): void {
    const rv = parseInt(bookmark.resourceVersion, 10);
    if (!isNaN(rv) && rv > this.currentResourceVersion) {
      this.currentResourceVersion = rv;
    }
  }

  size(): number {
    return this.cache.size;
  }
}

/**
 * Simulates pagination vs unpaginated LIST overhead.
 */
export function paginateList<T>(
  items: T[],
  options: { limit?: number; continueToken?: string } = {},
): { items: T[]; continueToken?: string; memoryPayloadBytes: number } {
  const limit = options.limit ?? items.length;
  const startIndex = options.continueToken ? parseInt(options.continueToken, 10) : 0;
  const pageItems = items.slice(startIndex, startIndex + limit);
  const nextToken = startIndex + limit < items.length ? String(startIndex + limit) : undefined;
  const memoryPayloadBytes = utf8ByteLength(JSON.stringify(pageItems));

  return {
    items: pageItems,
    continueToken: nextToken,
    memoryPayloadBytes,
  };
}

export class EtcdMvccEngine {
  public revision = 1;
  public quotaBytes: number;
  /** The size of the database file, including pages that a compaction has freed. */
  public currentSizeBytes = 0;
  public alarmNoSpace = false;
  private freeBytes = 0;
  private compactedRevision = 0;
  /** Every version in the order of its revision. A version without a value is a deletion. */
  private history: { key: string; value?: string; revision: number }[] = [];

  constructor(quotaBytes = 2 * 1024 * 1024 * 1024) {
    // Default 2 GiB
    this.quotaBytes = quotaBytes;
  }

  put(key: string, value: string): { revision: number } {
    const size = utf8ByteLength(value);
    if (this.alarmNoSpace || this.currentSizeBytes + size >= this.quotaBytes) {
      this.alarmNoSpace = true;
      throw new Error('etcdserver: mvcc: database space exceeded');
    }

    const reused = Math.min(this.freeBytes, size);
    this.freeBytes -= reused;
    this.currentSizeBytes += size - reused;
    this.history.push({ key, value, revision: ++this.revision });
    return { revision: this.revision };
  }

  /** Deletes succeed even when alarmNoSpace is active. The size of the deletion marker is ignored here. */
  delete(key: string): void {
    if (this.get(key) !== undefined) this.history.push({ key, revision: ++this.revision });
  }

  /** Reads succeed even when alarmNoSpace is active. */
  get(key: string): string | undefined {
    return this.history.findLast((version) => version.key === key)?.value;
  }

  /** Drops the versions that were replaced up to targetRevision. The file keeps its size. */
  compact(targetRevision: number): void {
    if (targetRevision > this.revision) {
      throw new Error('etcdserver: mvcc: required revision is a future revision');
    }
    if (targetRevision <= this.compactedRevision) {
      throw new Error('etcdserver: mvcc: required revision has been compacted');
    }
    this.compactedRevision = targetRevision;

    const latest = new Map<string, number>();
    for (const { key, revision } of this.history) {
      if (revision <= targetRevision) latest.set(key, revision);
    }
    this.history = this.history.filter(({ key, value, revision }) => {
      const isKept =
        revision > targetRevision || (revision === latest.get(key) && value !== undefined);
      if (!isKept) this.freeBytes += utf8ByteLength(value ?? '');
      return isKept;
    });
  }

  /** Returns the free pages to the file system. The alarm stays until somebody disarms it. */
  defrag(): void {
    this.currentSizeBytes -= this.freeBytes;
    this.freeBytes = 0;
  }

  /** The next write raises the alarm again if the database is still too large. */
  disarmAlarm(): void {
    this.alarmNoSpace = false;
  }
}

// ============================================================================
// 4. Node Internals: kubelet, QoS, CFS Throttling, and PSI Eviction
// ============================================================================

export type QoSClass = 'Guaranteed' | 'Burstable' | 'BestEffort';

export interface ResourceRequirements {
  requests?: { cpu?: string; memory?: string };
  limits?: { cpu?: string; memory?: string };
}

export interface ContainerSpec {
  name: string;
  image: string;
  resources?: ResourceRequirements;
  restartPolicy?: 'Always'; // Native sidecar
}

export interface PodSpec {
  containers: ContainerSpec[];
  initContainers?: ContainerSpec[];
  priority?: number;
}

export function checkKubeletCgroupSupport(
  hostCgroupVersion: 1 | 2,
  kubeletVersion: string,
  failCgroupV1 = true,
): { ok: boolean; error?: string } {
  const [major, minor] = kubeletVersion.split('.').map(Number);
  const is135OrHigher = (major ?? 0) > 1 || ((major ?? 0) === 1 && (minor ?? 0) >= 35);

  if (is135OrHigher && hostCgroupVersion === 1 && failCgroupV1) {
    return {
      ok: false,
      error:
        'cgroup v1 is unsupported; kubelet fails to start when FailCgroupV1=true in Kubernetes >= 1.35',
    };
  }
  return { ok: true };
}

export function classifyQoS(pod: PodSpec): QoSClass {
  const allContainers = [...(pod.initContainers ?? []), ...pod.containers];
  if (allContainers.length === 0) return 'BestEffort';

  let hasAnyRequestOrLimit = false;
  let allHaveCpuAndMemoryLimits = true;
  let allRequestsMatchLimits = true;

  for (const c of allContainers) {
    const req = c.resources?.requests;
    const lim = c.resources?.limits;

    if (req?.cpu || req?.memory || lim?.cpu || lim?.memory) {
      hasAnyRequestOrLimit = true;
    }

    if (!lim?.cpu || !lim?.memory) {
      allHaveCpuAndMemoryLimits = false;
      allRequestsMatchLimits = false;
    } else {
      const cpuMatch = (req?.cpu ?? lim.cpu) === lim.cpu;
      const memMatch = (req?.memory ?? lim.memory) === lim.memory;
      if (!cpuMatch || !memMatch) {
        allRequestsMatchLimits = false;
      }
    }
  }

  if (!hasAnyRequestOrLimit) return 'BestEffort';
  if (allHaveCpuAndMemoryLimits && allRequestsMatchLimits) return 'Guaranteed';
  return 'Burstable';
}

/**
 * Simulates CFS CPU quota throttling vs request-only execution.
 * Period = 100ms. If limit is 1.0 CPU, thread bursting 100ms within 20ms will be throttled for 80ms!
 */
export function simulateCfsThrottling(
  cpuLimitCores: number | null,
  workDurationMs: number, // e.g. 100ms of CPU compute required in a 100ms period
  threads = 1,
): { executionTimeMs: number; throttledPeriods: number; isThrottled: boolean } {
  const periodMs = 100;

  if (cpuLimitCores === null) {
    // Request-only: no CFS quota applied, thread runs to completion without CFS quota clamp
    return {
      executionTimeMs: Math.ceil(workDurationMs / threads),
      throttledPeriods: 0,
      isThrottled: false,
    };
  }

  const quotaPerPeriodMs = cpuLimitCores * periodMs;
  let remainingWork = workDurationMs;
  let periodsElapsed = 0;
  let totalTimeMs = 0;
  let throttledPeriods = 0;

  while (remainingWork > 0) {
    periodsElapsed++;
    const workThisPeriod = Math.min(remainingWork, quotaPerPeriodMs);
    remainingWork -= workThisPeriod;

    if (workThisPeriod >= quotaPerPeriodMs && remainingWork > 0) {
      throttledPeriods++;
      totalTimeMs += periodMs; // Throttled until next period!
    } else {
      totalTimeMs += workThisPeriod;
    }
  }

  return {
    executionTimeMs: totalTimeMs,
    throttledPeriods,
    isThrottled: throttledPeriods > 0,
  };
}

/**
 * Simulates kubelet memory eviction priority under node pressure (PSI / memory stall).
 * BestEffort pods are evicted first, then Burstable exceeding requests, Guaranteed last.
 */
export function determineEvictionOrder(
  pods: Array<{ name: string; qos: QoSClass; memoryUsageMb: number; memoryRequestMb: number }>,
): string[] {
  return [...pods]
    .sort((a, b) => {
      const qosScore = { BestEffort: 0, Burstable: 1, Guaranteed: 2 };
      if (qosScore[a.qos] !== qosScore[b.qos]) {
        return qosScore[a.qos] - qosScore[b.qos]; // Lowest score evicted first
      }
      // For Burstable: highest excess over request evicted first
      const aExcess = Math.max(0, a.memoryUsageMb - a.memoryRequestMb);
      const bExcess = Math.max(0, b.memoryUsageMb - b.memoryRequestMb);
      if (aExcess !== bExcess) {
        return bExcess - aExcess;
      }
      return b.memoryUsageMb - a.memoryUsageMb;
    })
    .map((p) => p.name);
}

export interface PlegContainer {
  id: string;
  podId: string;
  state: 'Created' | 'Running' | 'Exited' | 'Unknown';
}

export interface PlegEvent {
  type: 'ContainerStarted' | 'ContainerDied';
  podId: string;
  containerId: string;
}

/**
 * Models one PLEG relist iteration: diff live CRI container state against the cached map,
 * emit only lifecycle transitions, and flag PLEGUnhealthy when relist exceeds 3 minutes.
 */
export function evaluatePlegRelist(
  cachedContainers: Record<string, PlegContainer>,
  liveContainers: PlegContainer[],
  relistDurationMs: number,
): {
  events: PlegEvent[];
  cachedContainers: Record<string, PlegContainer>;
  plegUnhealthy: boolean;
  nodeCondition: 'PLEGUnhealthy' | 'Healthy';
} {
  const events: PlegEvent[] = [];
  const nextCache: Record<string, PlegContainer> = { ...cachedContainers };

  for (const container of liveContainers) {
    const prev = cachedContainers[container.id];
    if (!prev && container.state === 'Running') {
      events.push({
        type: 'ContainerStarted',
        podId: container.podId,
        containerId: container.id,
      });
    } else if (prev && prev.state === 'Running' && container.state === 'Exited') {
      events.push({
        type: 'ContainerDied',
        podId: container.podId,
        containerId: container.id,
      });
    }
    nextCache[container.id] = container;
  }

  const plegUnhealthy = relistDurationMs > 180_000;
  return {
    events,
    cachedContainers: nextCache,
    plegUnhealthy,
    nodeCondition: plegUnhealthy ? 'PLEGUnhealthy' : 'Healthy',
  };
}

/**
 * Models the kubelet SyncLoop queue fan-in: PLEG events, pod config updates, and eviction tick
 * each enqueue affected Pod UIDs, deduplicated so one active worker processes each pod.
 */
export function dispatchPodSyncEvents(
  plegEvents: PlegEvent[],
  configPodIds: string[],
  evictionTick = false,
  evictedPodIds: string[] = [],
): { workQueue: string[]; evictionChecked: boolean; evictedPodIds: string[] } {
  const seen = new Set<string>();
  const workQueue: string[] = [];
  const enqueue = (podId: string) => {
    if (!seen.has(podId)) {
      seen.add(podId);
      workQueue.push(podId);
    }
  };
  for (const event of plegEvents) enqueue(event.podId);
  for (const podId of configPodIds) enqueue(podId);
  if (evictionTick) {
    for (const podId of evictedPodIds) enqueue(podId);
  }
  return {
    workQueue,
    evictionChecked: evictionTick,
    evictedPodIds: evictionTick ? [...evictedPodIds] : [],
  };
}

// ============================================================================
// 5. Pod Lifecycle, Probes, Rollouts, and Termination Races
// ============================================================================

export interface ProbeConfig {
  initialDelaySeconds?: number;
  periodSeconds?: number;
  failureThreshold?: number;
  successThreshold?: number;
}

export class PodProbeStateMachine {
  public startupPassed = false;
  public isReady = false;
  public restartCount = 0;
  public consecutiveFailures = 0;
  public hasStartupProbe: boolean;
  public livenessConfig: ProbeConfig;

  constructor(hasStartupProbe: boolean, livenessConfig: ProbeConfig = { failureThreshold: 3 }) {
    this.hasStartupProbe = hasStartupProbe;
    this.livenessConfig = livenessConfig;
  }

  stepProbe(
    probeType: 'startup' | 'liveness' | 'readiness',
    success: boolean,
  ): { restarted: boolean; ready: boolean } {
    let restarted = false;

    if (probeType === 'startup') {
      if (success) {
        this.startupPassed = true;
      }
    } else if (probeType === 'liveness') {
      // Liveness probe only evaluates if startup probe passed (or not configured)
      if (!this.hasStartupProbe || this.startupPassed) {
        if (!success) {
          this.consecutiveFailures++;
          if (this.consecutiveFailures >= (this.livenessConfig.failureThreshold ?? 3)) {
            this.restartCount++;
            this.consecutiveFailures = 0;
            restarted = true;
            this.isReady = false;
          }
        } else {
          this.consecutiveFailures = 0;
        }
      }
    } else if (probeType === 'readiness') {
      if (!this.hasStartupProbe || this.startupPassed) {
        this.isReady = success;
      }
    }

    return { restarted, ready: this.isReady };
  }
}

/**
 * Simulates pod graceful shutdown vs network endpoint removal race.
 * If preStop hook is absent, SIGTERM immediately closes listen socket while endpoints still route traffic -> 502s!
 */
export function simulateTerminationRace(options: {
  hasPreStopSleep: boolean;
  preStopDurationSeconds: number;
  endpointRemovalDelaySeconds: number; // typically 2-3s for kube-proxy/ingress iptables sync
}): { droppedRequests: number; finalStatus: 'clean-zero-downtime' | '502-bad-gateway-race' } {
  const { hasPreStopSleep, preStopDurationSeconds, endpointRemovalDelaySeconds } = options;

  if (!hasPreStopSleep || preStopDurationSeconds < endpointRemovalDelaySeconds) {
    const vulnerableWindowSeconds =
      endpointRemovalDelaySeconds - (hasPreStopSleep ? preStopDurationSeconds : 0);
    const droppedRequests = Math.max(1, Math.floor(vulnerableWindowSeconds * 50)); // traffic received after container died
    return {
      droppedRequests,
      finalStatus: '502-bad-gateway-race',
    };
  }

  return {
    droppedRequests: 0,
    finalStatus: 'clean-zero-downtime',
  };
}

/**
 * Calculates Deployment maxSurge and maxUnavailable rollout bounds.
 */
export function calculateRolloutBounds(
  replicas: number,
  maxSurge: number | string,
  maxUnavailable: number | string,
): {
  maxAllowedPods: number;
  minAvailablePods: number;
  surgeCount: number;
  unavailableCount: number;
} {
  const surgeCount =
    typeof maxSurge === 'string' && maxSurge.endsWith('%')
      ? Math.ceil((replicas * parseInt(maxSurge, 10)) / 100)
      : Number(maxSurge);

  const unavailableCount =
    typeof maxUnavailable === 'string' && maxUnavailable.endsWith('%')
      ? Math.floor((replicas * parseInt(maxUnavailable, 10)) / 100)
      : Number(maxUnavailable);

  const maxAllowedPods = replicas + surgeCount;
  const minAvailablePods = Math.max(0, replicas - unavailableCount);

  return { maxAllowedPods, minAvailablePods, surgeCount, unavailableCount };
}

export interface RolloutReplicaSet {
  name: string;
  templateHash: string;
  creationTimestamp: string;
  replicas: number;
  readyReplicas: number;
}

export interface RolloutDeployment {
  name: string;
  replicas: number;
  templateHash: string;
  strategy: {
    maxSurge: number | string;
    maxUnavailable: number | string;
  };
}

export interface ReplicaSetScaleMutation {
  name: string;
  previousReplicas: number;
  nextReplicas: number;
  reason: 'scale-up-target' | 'scale-down-old';
}

export interface RolloutReconcileResult {
  replicaSets: RolloutReplicaSet[];
  mutations: ReplicaSetScaleMutation[];
  bounds: ReturnType<typeof calculateRolloutBounds>;
  complete: boolean;
}

/**
 * Reconciles one pass of a Deployment rolling update:
 * creates/finds the target ReplicaSet, scales it up within maxSurge, then scales
 * down oldest ReplicaSets within maxUnavailable.
 */
export function reconcileDeploymentRollingUpdate(
  deployment: RolloutDeployment,
  allReplicaSets: readonly RolloutReplicaSet[],
): RolloutReconcileResult {
  const replicaSets = allReplicaSets.map((rs) => ({ ...rs }));
  let target = replicaSets.find((rs) => rs.templateHash === deployment.templateHash);
  if (!target) {
    target = {
      name: `${deployment.name}-${deployment.templateHash}`,
      templateHash: deployment.templateHash,
      creationTimestamp: new Date(0).toISOString(),
      replicas: 0,
      readyReplicas: 0,
    };
    replicaSets.push(target);
  }
  const oldReplicaSets = replicaSets
    .filter((rs) => rs !== target)
    .sort(
      (a, b) =>
        a.creationTimestamp.localeCompare(b.creationTimestamp) || a.name.localeCompare(b.name),
    );
  const bounds = calculateRolloutBounds(
    deployment.replicas,
    deployment.strategy.maxSurge,
    deployment.strategy.maxUnavailable,
  );
  const currentTotal = replicaSets.reduce((sum, rs) => sum + rs.replicas, 0);
  const currentReady = replicaSets.reduce((sum, rs) => sum + rs.readyReplicas, 0);
  const mutations: ReplicaSetScaleMutation[] = [];
  const complete =
    target.replicas === deployment.replicas && target.readyReplicas === deployment.replicas;

  // Step 1: scale up the target ReplicaSet within surge boundaries.
  if (currentTotal < bounds.maxAllowedPods && target.replicas < deployment.replicas) {
    const previous = target.replicas;
    const scaleUp = Math.min(
      bounds.maxAllowedPods - currentTotal,
      deployment.replicas - target.replicas,
    );
    target.replicas += scaleUp;
    mutations.push({
      name: target.name,
      previousReplicas: previous,
      nextReplicas: target.replicas,
      reason: 'scale-up-target',
    });
    return { replicaSets, mutations, bounds, complete };
  }

  // Step 2: scale down old ReplicaSets within availability boundaries.
  if (currentReady > bounds.minAvailablePods) {
    let availableScaleDown = currentReady - bounds.minAvailablePods;
    for (const old of oldReplicaSets) {
      if (old.replicas <= 0 || availableScaleDown <= 0) continue;
      const previous = old.replicas;
      const scaleDown = Math.min(availableScaleDown, old.replicas);
      old.replicas -= scaleDown;
      availableScaleDown -= scaleDown;
      mutations.push({
        name: old.name,
        previousReplicas: previous,
        nextReplicas: old.replicas,
        reason: 'scale-down-old',
      });
    }
  }
  return { replicaSets, mutations, bounds, complete };
}

// ============================================================================
// 6. Configuration, Secrets, In-Place Resize, and HPA
// ============================================================================

export function decodeSecret(data: Record<string, string>): Record<string, string> {
  const decoded: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    decoded[k] = Buffer.from(v, 'base64').toString('utf-8');
  }
  return decoded;
}

export function encodeSecret(data: Record<string, string>): Record<string, string> {
  const encoded: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    encoded[k] = Buffer.from(v, 'utf-8').toString('base64');
  }
  return encoded;
}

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
    return 0; // v1.37 scale-to-zero beta
  }

  const rawDesired = Math.ceil(
    options.currentReplicas * (options.currentMetricValue / options.targetMetricValue),
  );
  const min = options.minReplicas ?? 1;
  const max = options.maxReplicas ?? 10;

  return Math.max(min, Math.min(max, rawDesired));
}

// ============================================================================
// 7. Scheduling: Filter / Score Pipeline & PDB Drain Deadlock
// ============================================================================

export interface NodeInfo {
  name: string;
  labels: Record<string, string>;
  taints?: Array<{
    key: string;
    value?: string;
    effect: 'NoSchedule' | 'PreferNoSchedule' | 'NoExecute';
  }>;
  allocatableCpu: number;
  allocatableMemoryMb: number;
  usedCpu: number;
  usedMemoryMb: number;
}

export interface SchedulingPod {
  name: string;
  priority?: number;
  requiredCpu: number;
  requiredMemoryMb: number;
  nodeSelector?: Record<string, string>;
  tolerations?: Array<{
    key?: string;
    value?: string;
    operator?: 'Equal' | 'Exists';
    effect?: string;
  }>;
}

export function filterNodes(
  pod: SchedulingPod,
  nodes: NodeInfo[],
): { eligible: NodeInfo[]; failures: Map<string, string[]> } {
  const eligible: NodeInfo[] = [];
  const failures = new Map<string, string[]>();

  for (const node of nodes) {
    const nodeFailures: string[] = [];

    // Node Resources Fit
    if (node.allocatableCpu - node.usedCpu < pod.requiredCpu) {
      nodeFailures.push(
        `Insufficient CPU: free ${node.allocatableCpu - node.usedCpu} < needed ${pod.requiredCpu}`,
      );
    }
    if (node.allocatableMemoryMb - node.usedMemoryMb < pod.requiredMemoryMb) {
      nodeFailures.push(
        `Insufficient memory: free ${node.allocatableMemoryMb - node.usedMemoryMb}MB < needed ${pod.requiredMemoryMb}MB`,
      );
    }

    // NodeSelector
    if (pod.nodeSelector) {
      for (const [k, v] of Object.entries(pod.nodeSelector)) {
        if (node.labels[k] !== v) {
          nodeFailures.push(`NodeSelectorMismatch: label ${k}=${v} not on node`);
        }
      }
    }

    // Taints & Tolerations
    if (node.taints) {
      for (const taint of node.taints) {
        if (taint.effect === 'NoSchedule') {
          const tolerated = pod.tolerations?.some((tol) => {
            if (tol.operator === 'Exists') return !tol.key || tol.key === taint.key;
            return tol.key === taint.key && tol.value === taint.value;
          });
          if (!tolerated) {
            nodeFailures.push(`UntoleratedTaint: ${taint.key}=${taint.value}:${taint.effect}`);
          }
        }
      }
    }

    if (nodeFailures.length === 0) {
      eligible.push(node);
    } else {
      failures.set(node.name, nodeFailures);
    }
  }

  return { eligible, failures };
}

export interface SchedulingPlugin {
  name: string;
  weight?: number;
  preFilter?: (pod: SchedulingPod) => boolean;
  filter?: (pod: SchedulingPod, node: NodeInfo) => boolean;
  postFilter?: (
    pod: SchedulingPod,
    nodes: NodeInfo[],
    feasible: NodeInfo[],
  ) => { victimNode?: NodeInfo; victims?: string[] } | undefined;
  preScore?: (pod: SchedulingPod, feasible: NodeInfo[]) => void;
  score?: (pod: SchedulingPod, node: NodeInfo) => number;
  reserve?: (pod: SchedulingPod, node: NodeInfo) => boolean;
  permit?: (pod: SchedulingPod, node: NodeInfo) => boolean;
  preBind?: (pod: SchedulingPod, node: NodeInfo) => boolean;
  bind?: (pod: SchedulingPod, node: NodeInfo) => boolean;
  postBind?: (pod: SchedulingPod, node: NodeInfo) => void;
  unreserve?: (pod: SchedulingPod, node: NodeInfo) => void;
}

export interface SchedulingFrameworkResult {
  status: 'Scheduled' | 'Rejected' | 'Unschedulable' | 'ReserveFailed' | 'BindFailed';
  selectedNode?: string;
  feasibleNodes: string[];
  scores: Record<string, number>;
  evictedVictims: string[];
  reserved: boolean;
  unreserved: boolean;
  bound: boolean;
}

/**
 * Runs the Kubernetes scheduling framework pipeline:
 * PreFilter -> Filter -> PostFilter preemption -> PreScore/Score -> ArgMax ->
 * Reserve -> Permit/PreBind/Bind/PostBind with Unreserve on bind failure.
 */
export function runSchedulingFramework(
  pod: SchedulingPod,
  allNodes: readonly NodeInfo[],
  plugins: readonly SchedulingPlugin[],
  tieBreak: (nodeNames: string[]) => string = (names) => names.slice().sort()[0]!,
): SchedulingFrameworkResult {
  const empty = (status: SchedulingFrameworkResult['status']): SchedulingFrameworkResult => ({
    status,
    feasibleNodes: [],
    scores: {},
    evictedVictims: [],
    reserved: false,
    unreserved: false,
    bound: false,
  });
  if (plugins.some((plugin) => plugin.preFilter && !plugin.preFilter(pod))) {
    return empty('Rejected');
  }

  let feasible = allNodes.filter((node) =>
    plugins.every((plugin) => !plugin.filter || plugin.filter(pod, node)),
  );
  const evictedVictims: string[] = [];
  if (feasible.length === 0) {
    let preempted: { victimNode?: NodeInfo; victims?: string[] } | undefined;
    for (const plugin of plugins) {
      if (!plugin.postFilter) continue;
      preempted = plugin.postFilter(pod, [...allNodes], feasible);
      if (preempted?.victimNode) break;
    }
    if (!preempted?.victimNode) {
      return { ...empty('Unschedulable'), feasibleNodes: [] };
    }
    evictedVictims.push(...(preempted.victims ?? []));
    feasible = [preempted.victimNode];
  }

  for (const plugin of plugins) plugin.preScore?.(pod, feasible);
  const scores: Record<string, number> = {};
  for (const node of feasible) {
    let totalScore = 0;
    for (const plugin of plugins) {
      if (!plugin.score) continue;
      totalScore += plugin.score(pod, node) * (plugin.weight ?? 1);
    }
    scores[node.name] = totalScore;
  }
  const topScore = Math.max(...Object.values(scores));
  const bestNodeName = tieBreak(
    Object.entries(scores)
      .filter(([, score]) => score === topScore)
      .map(([name]) => name),
  );
  const bestNode = feasible.find((node) => node.name === bestNodeName)!;

  let reserved = true;
  for (const plugin of plugins) {
    if (plugin.reserve && !plugin.reserve(pod, bestNode)) {
      reserved = false;
      break;
    }
  }
  if (!reserved) {
    for (const plugin of plugins) plugin.unreserve?.(pod, bestNode);
    return {
      status: 'ReserveFailed',
      selectedNode: bestNode.name,
      feasibleNodes: feasible.map((node) => node.name),
      scores,
      evictedVictims,
      reserved: false,
      unreserved: true,
      bound: false,
    };
  }

  let attempt = true;
  for (const plugin of plugins) {
    if (plugin.permit && !plugin.permit(pod, bestNode)) attempt = false;
    if (plugin.preBind && !plugin.preBind(pod, bestNode)) attempt = false;
  }
  if (attempt) {
    for (const plugin of plugins) {
      if (plugin.bind && !plugin.bind(pod, bestNode)) {
        attempt = false;
        break;
      }
    }
  }
  if (!attempt) {
    for (const plugin of plugins) plugin.unreserve?.(pod, bestNode);
    return {
      status: 'BindFailed',
      selectedNode: bestNode.name,
      feasibleNodes: feasible.map((node) => node.name),
      scores,
      evictedVictims,
      reserved: true,
      unreserved: true,
      bound: false,
    };
  }
  for (const plugin of plugins) plugin.postBind?.(pod, bestNode);
  return {
    status: 'Scheduled',
    selectedNode: bestNode.name,
    feasibleNodes: feasible.map((node) => node.name),
    scores,
    evictedVictims,
    reserved: true,
    unreserved: false,
    bound: true,
  };
}

export interface PodDisruptionBudget {
  name: string;
  selector: Record<string, string>;
  minAvailable?: number;
  maxUnavailable?: number;
}

export function simulateNodeDrain(
  nodeName: string,
  podsOnNode: Array<{ name: string; labels: Record<string, string>; namespace: string }>,
  allPodsInCluster: Array<{
    name: string;
    labels: Record<string, string>;
    namespace: string;
    node: string;
  }>,
  pdbs: PodDisruptionBudget[],
): { canDrain: boolean; blockedReason?: string } {
  for (const pod of podsOnNode) {
    for (const pdb of pdbs) {
      const matches = Object.entries(pdb.selector).every(([k, v]) => pod.labels[k] === v);
      if (matches) {
        const totalReplicas = allPodsInCluster.filter((p) =>
          Object.entries(pdb.selector).every(([k, v]) => p.labels[k] === v),
        ).length;

        if (pdb.minAvailable !== undefined) {
          const currentAvailable = totalReplicas;
          // If minAvailable == replicas (e.g. 1 == 1), disruptionsAllowed is 0!
          const disruptionsAllowed = Math.max(0, currentAvailable - pdb.minAvailable);
          if (disruptionsAllowed <= 0) {
            return {
              canDrain: false,
              blockedReason: `Cannot evict pod ${pod.name}: PDB ${pdb.name} minAvailable (${pdb.minAvailable}) equals total replicas (${totalReplicas}); disruptionsAllowed = 0 (drain deadlock)`,
            };
          }
        }
      }
    }
  }

  return { canDrain: true };
}

// ============================================================================
// 8. Networking, CoreDNS ndots, and NetworkPolicy
// ============================================================================

export function calculateCoreDnsSearchExpansion(
  queryDomain: string,
  searchDomains: string[],
  ndots = 5,
): { queriesIssued: string[]; resolvedImmediately: boolean } {
  if (queryDomain.endsWith('.')) {
    const cleanDomain = queryDomain.replace(/\.$/, '');
    return { queriesIssued: [cleanDomain], resolvedImmediately: true };
  }

  const dotCount = (queryDomain.match(/\./g) || []).length;
  const queriesIssued: string[] = [];

  if (dotCount >= ndots) {
    // Treat as absolute first
    queriesIssued.push(queryDomain);
    return { queriesIssued, resolvedImmediately: true };
  }

  // Appends search domains first!
  for (const domain of searchDomains) {
    queriesIssued.push(`${queryDomain}.${domain}`);
  }
  queriesIssued.push(queryDomain); // Finally tries raw domain

  return { queriesIssued, resolvedImmediately: false };
}

export interface ObjectMeta {
  name: string;
  namespace?: string;
  deletionTimestamp?: string;
  finalizers?: string[];
  annotations?: Record<string, string>;
  labels?: Record<string, string>;
}

export function detectOrphanedFinalizerDeadlock(
  objectMeta: ObjectMeta,
  controllerReachable: boolean,
): { isStuck: boolean; reason: string } {
  if (objectMeta.deletionTimestamp && objectMeta.finalizers && objectMeta.finalizers.length > 0) {
    if (!controllerReachable) {
      return {
        isStuck: true,
        reason: `Object ${objectMeta.name} is stuck in Terminating status: deletionTimestamp is set and finalizers [${objectMeta.finalizers.join(', ')}] remain, but controller managing them is unreachable.`,
      };
    }
    return {
      isStuck: true,
      reason: `Object ${objectMeta.name} is Terminating, waiting for finalizers [${objectMeta.finalizers.join(', ')}] to be cleared by controller.`,
    };
  }
  return { isStuck: false, reason: 'Object is not stuck or not terminating' };
}

export function detectMutableLatestNodeSkew(
  imageRef: string,
  imagePullPolicy: string,
  nodeDigests: Record<string, string>,
): { hasVersionSkew: boolean; warning: string } {
  const isLatest = imageRef.includes(':latest') || !imageRef.includes(':');
  if (isLatest && imagePullPolicy === 'IfNotPresent') {
    const digests = Object.values(nodeDigests);
    const uniqueDigests = new Set(digests);
    if (uniqueDigests.size > 1) {
      return {
        hasVersionSkew: true,
        warning: `Node version skew detected for mutable image reference '${imageRef}' with pullPolicy: IfNotPresent. Nodes have differing underlying image digests: [${Array.from(uniqueDigests).join(', ')}].`,
      };
    }
  }
  return { hasVersionSkew: false, warning: 'No node version skew detected' };
}

export function auditIngressControllerMigration(
  ingressClassName: string,
  isIngressNginx: boolean,
  hasGatewayApiRoute: boolean,
): { status: 'Compliant' | 'NonCompliant'; recommendation: string } {
  if (isIngressNginx && ingressClassName === 'nginx') {
    return {
      status: 'NonCompliant',
      recommendation: `Ingress controller 'k8s.io/ingress-nginx' reached official post-March 2026 retirement/unmaintained status. Migrate immediately to Gateway API v1.5 (HTTPRoute / GatewayClass).`,
    };
  }
  if (!hasGatewayApiRoute && ingressClassName === 'nginx') {
    return {
      status: 'NonCompliant',
      recommendation: `Legacy Ingress resource active. Migrate to Gateway API for cross-namespace routing and reference grants.`,
    };
  }
  return {
    status: 'Compliant',
    recommendation: 'Ingress routing migrated or compliant with Gateway API v1.5 standards.',
  };
}

export interface NetworkPolicySpec {
  podSelector: Record<string, string>;
  policyTypes: Array<'Ingress' | 'Egress'>;
  egress?: Array<{
    to?: Array<{
      podSelector?: Record<string, string>;
      namespaceSelector?: Record<string, string>;
    }>;
    ports?: Array<{ protocol: 'TCP' | 'UDP'; port: number }>;
  }>;
}

export function evaluateEgressPolicy(
  targetPort: number,
  protocol: 'TCP' | 'UDP',
  policies: NetworkPolicySpec[],
): { allowed: boolean; blockedReason?: string } {
  if (policies.length === 0) {
    return { allowed: true }; // Default allow
  }

  const egressPolicies = policies.filter((p) => p.policyTypes.includes('Egress'));
  if (egressPolicies.length === 0) {
    return { allowed: true };
  }

  // Check if any rule explicitly allows this port
  for (const policy of egressPolicies) {
    if (!policy.egress || policy.egress.length === 0) {
      continue; // empty egress list means default deny all
    }
    for (const rule of policy.egress) {
      if (!rule.ports || rule.ports.length === 0) {
        return { allowed: true }; // all ports allowed
      }
      for (const p of rule.ports) {
        if (p.port === targetPort && p.protocol === protocol) {
          return { allowed: true };
        }
      }
    }
  }

  return {
    allowed: false,
    blockedReason: `Egress to ${protocol}/${targetPort} dropped by default-deny NetworkPolicy (missing DNS port 53 egress rule)`,
  };
}

export function cniSupportsNetworkPolicy(cniName: string): boolean {
  const supported = ['cilium', 'calico', 'antrea', 'ovn-kubernetes', 'kube-router'];
  return supported.includes(cniName.toLowerCase());
}

// ============================================================================
// 9. Gateway API v1.6 & ReferenceGrant
// ============================================================================

export interface ReferenceGrant {
  metadata: { name: string; namespace: string };
  spec: {
    from: Array<{ group: string; kind: string; namespace: string }>;
    to: Array<{ group: string; kind: string; name?: string }>;
  };
}

export interface HTTPRouteBackendRef {
  name: string;
  namespace?: string;
  port: number;
}

export interface HTTPRouteRequest {
  host: string;
  path: string;
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
}

export interface HTTPRouteMatchCriteria {
  path?: { type: 'Exact' | 'PathPrefix' | 'RegularExpression'; value: string };
  headers?: Array<{ name: string; value: string }>;
  queryParams?: Array<{ name: string; value: string }>;
}

export interface HTTPRouteRule {
  matches?: HTTPRouteMatchCriteria[];
  backendRefs?: HTTPRouteBackendRef[];
}

export interface HTTPRouteResource {
  metadata: { name: string; namespace: string; creationTimestamp: string };
  spec: { hostnames?: string[]; rules: HTTPRouteRule[] };
}

function hostnameMatch(
  user: HTTPRouteRequest,
  hostnames: string[] | undefined,
): {
  matched: boolean;
  specificity: 1 | 2 | 3;
} {
  if (!hostnames || hostnames.length === 0) {
    return { matched: true, specificity: 1 };
  }
  let best: 0 | 1 | 2 | 3 = 0;
  for (const hostname of hostnames) {
    if (hostname === user.host) {
      // Exact hostnames beat wildcards. Putting both in a list is unusual, but handle it.
      return { matched: true, specificity: 3 };
    }
    if (hostname.startsWith('*.')) {
      const suffix = hostname.slice(1); // ".example.com"
      if (user.host.endsWith(suffix) && user.host.length > suffix.length) {
        best = Math.max(best, 2) as 2;
      }
    } else if (hostname === '*') {
      // Bare '*' has the same specificity as an omitted hostname.
      best = Math.max(best, 1) as 1;
    }
  }
  return best === 0 ? { matched: false, specificity: 1 } : { matched: true, specificity: best };
}

function pathMatch(requestPath: string, path: HTTPRouteMatchCriteria['path']): boolean {
  if (!path) return true;
  if (path.type === 'Exact') return requestPath === path.value;
  if (path.type === 'RegularExpression') {
    try {
      return new RegExp(path.value).test(requestPath);
    } catch {
      return false;
    }
  }
  // PathPrefix is element-wise in Gateway API: "/" matches everything, "/foo" matches
  // "/foo" and "/foo/bar" but not "/foobar".
  if (path.value === '/' || path.value === '') return requestPath.startsWith('/');
  const normalized = path.value.endsWith('/') ? path.value.slice(0, -1) : path.value;
  return requestPath === normalized || requestPath.startsWith(`${normalized}/`);
}

function matchCriteriaSatisfied(request: HTTPRouteRequest, match: HTTPRouteMatchCriteria): boolean {
  if (!pathMatch(request.path, match.path)) return false;
  for (const header of match.headers ?? []) {
    const actual = request.headers?.[header.name] ?? request.headers?.[header.name.toLowerCase()];
    if (actual !== header.value) return false;
  }
  for (const query of match.queryParams ?? []) {
    if (request.queryParams?.[query.name] !== query.value) return false;
  }
  return true;
}

/**
 * Models HTTPRoute match collection and Gateway API precedence tuple ordering:
 * (hostname specificity, path type, path length, header count, query count,
 *  create timestamp, namespace/name).
 */
export function evaluateGatewayRouteMatch(
  request: HTTPRouteRequest,
  routes: HTTPRouteResource[],
):
  | {
      status: 200;
      winner: { routeNamespace: string; routeName: string; ruleIndex: number };
      backendRefs: HTTPRouteBackendRef[];
    }
  | { status: 404; reason: 'Not Found' } {
  interface Candidate {
    route: HTTPRouteResource;
    rule: HTTPRouteRule;
    ruleIndex: number;
    hostnameSpecificity: number;
    pathTypeScore: number;
    pathLength: number;
    headerCount: number;
    queryCount: number;
    createdAt: number;
    resourceKey: string;
  }
  const candidates: Candidate[] = [];

  for (const route of routes) {
    const host = hostnameMatch(request, route.spec.hostnames);
    if (!host.matched) continue;
    route.spec.rules.forEach((rule, ruleIndex) => {
      for (const match of rule.matches ?? [{ path: { type: 'PathPrefix', value: '/' } }]) {
        if (!matchCriteriaSatisfied(request, match)) continue;
        const pathType = match.path?.type ?? 'PathPrefix';
        candidates.push({
          route,
          rule,
          ruleIndex,
          hostnameSpecificity: host.specificity,
          pathTypeScore: pathType === 'Exact' ? 3 : pathType === 'PathPrefix' ? 2 : 1,
          pathLength: match.path?.value.length ?? 0,
          headerCount: match.headers?.length ?? 0,
          queryCount: match.queryParams?.length ?? 0,
          createdAt: Date.parse(route.metadata.creationTimestamp),
          resourceKey: `${route.metadata.namespace}/${route.metadata.name}`,
        });
      }
    });
  }

  if (candidates.length === 0) {
    return { status: 404, reason: 'Not Found' };
  }

  candidates.sort((a, b) => {
    if (a.hostnameSpecificity !== b.hostnameSpecificity) {
      return b.hostnameSpecificity - a.hostnameSpecificity;
    }
    if (a.pathTypeScore !== b.pathTypeScore) return b.pathTypeScore - a.pathTypeScore;
    if (a.pathLength !== b.pathLength) return b.pathLength - a.pathLength;
    if (a.headerCount !== b.headerCount) return b.headerCount - a.headerCount;
    if (a.queryCount !== b.queryCount) return b.queryCount - a.queryCount;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.resourceKey.localeCompare(b.resourceKey);
  });

  const winner = candidates[0]!;
  return {
    status: 200,
    winner: {
      routeNamespace: winner.route.metadata.namespace,
      routeName: winner.route.metadata.name,
      ruleIndex: winner.ruleIndex,
    },
    backendRefs: winner.rule.backendRefs ?? [],
  };
}

export function evaluateCrossNamespaceRouting(
  routeNamespace: string,
  backend: HTTPRouteBackendRef,
  grants: ReferenceGrant[],
): { allowed: boolean; condition: string } {
  const targetNamespace = backend.namespace ?? routeNamespace;

  if (targetNamespace === routeNamespace) {
    return { allowed: true, condition: 'ResolvedRefs: True' };
  }

  // Cross-namespace backend reference requires ReferenceGrant in target namespace
  const grantExists = grants.some((g) => {
    if (g.metadata.namespace !== targetNamespace) return false;
    const fromMatches = g.spec.from.some(
      (f) => f.kind === 'HTTPRoute' && f.namespace === routeNamespace,
    );
    const toMatches = g.spec.to.some(
      (t) => t.kind === 'Service' && (!t.name || t.name === backend.name),
    );
    return fromMatches && toMatches;
  });

  if (grantExists) {
    return { allowed: true, condition: 'ResolvedRefs: True' };
  }

  return {
    allowed: false,
    condition: 'ResolvedRefs: False (RefNotPermitted: ReferenceGrant missing in target namespace)',
  };
}

// ============================================================================
// 10. Storage: PV/PVC Binding & CSI VolumeGroupSnapshots
// ============================================================================

export function validateVersionSkew(
  apiserverVersion: string,
  component: 'kubelet' | 'kube-controller-manager' | 'kube-scheduler' | 'kubectl',
  componentVersion: string,
): { valid: boolean; error?: string } {
  const [, apiMinor] = apiserverVersion.split('.').map(Number);
  const [, compMinor] = componentVersion.split('.').map(Number);

  if (apiMinor === undefined || compMinor === undefined) {
    return { valid: false, error: 'Invalid semver format' };
  }

  const delta = apiMinor - compMinor;

  if (component === 'kubelet') {
    // Kubelet can lag up to N-3, cannot be ahead of apiserver
    if (delta < 0) {
      return {
        valid: false,
        error: `Kubelet v${componentVersion} cannot be newer than kube-apiserver v${apiserverVersion}`,
      };
    }
    if (delta > 3) {
      return {
        valid: false,
        error: `Kubelet v${componentVersion} lags more than 3 minor versions behind kube-apiserver v${apiserverVersion}`,
      };
    }
    return { valid: true };
  }

  if (component === 'kube-controller-manager' || component === 'kube-scheduler') {
    // Control plane components cannot be newer and cannot lag more than N-1
    if (delta < 0) {
      return { valid: false, error: `${component} cannot be newer than kube-apiserver` };
    }
    if (delta > 1) {
      return {
        valid: false,
        error: `${component} v${componentVersion} lags more than 1 minor version behind kube-apiserver`,
      };
    }
    return { valid: true };
  }

  if (component === 'kubectl') {
    // kubectl supports N-1, N, N+1
    if (Math.abs(delta) > 1) {
      return {
        valid: false,
        error: `kubectl v${componentVersion} is outside supported skew range (+/- 1 minor) of kube-apiserver`,
      };
    }
    return { valid: true };
  }

  return { valid: true };
}

export function verifyEtcdSnapshot(snapshot: {
  sha256: string;
  totalKeys: number;
  revision: number;
  sizeBytes: number;
}): { valid: boolean; error?: string } {
  if (snapshot.sizeBytes <= 0) {
    return { valid: false, error: 'Snapshot file is empty or corrupted' };
  }
  if (snapshot.totalKeys <= 0) {
    return { valid: false, error: 'Snapshot contains 0 keys' };
  }
  if (snapshot.revision <= 0) {
    return { valid: false, error: 'Snapshot revision invalid' };
  }
  return { valid: true };
}

export function bindPvc(
  pvc: { volumeBindingMode: 'Immediate' | 'WaitForFirstConsumer'; requestedStorageMb: number },
  pv: { capacityMb: number; zone: string },
  podSelectedZone?: string,
): { bound: boolean; error?: string } {
  if (pv.capacityMb < pvc.requestedStorageMb) {
    return { bound: false, error: 'PV capacity insufficient' };
  }

  if (pvc.volumeBindingMode === 'Immediate') {
    // Binds PV before pod scheduling
    if (podSelectedZone && pv.zone !== podSelectedZone) {
      return {
        bound: false,
        error: `VolumeZoneMismatch: PV is in ${pv.zone} but pod scheduled in ${podSelectedZone}`,
      };
    }
    return { bound: true };
  }

  // WaitForFirstConsumer binds only after pod node zone is determined
  if (!podSelectedZone) {
    return { bound: false, error: 'Binding delayed until pod is scheduled (WaitForFirstConsumer)' };
  }

  if (pv.zone !== podSelectedZone) {
    return {
      bound: false,
      error: `VolumeZoneMismatch: PV is in ${pv.zone} while pod placed in ${podSelectedZone}`,
    };
  }

  return { bound: true };
}

// ============================================================================
// 11. Security: RBAC, Pod Security Admission (PSA) & CEL
// ============================================================================

export interface RbacRule {
  apiGroups: string[];
  resources: string[];
  verbs: string[];
  resourceNames?: string[];
}

export function evaluateRbac(
  rules: RbacRule[],
  req: { apiGroup: string; resource: string; verb: string; resourceName?: string },
): boolean {
  for (const rule of rules) {
    const groupMatch = rule.apiGroups.includes('*') || rule.apiGroups.includes(req.apiGroup);
    const resMatch = rule.resources.includes('*') || rule.resources.includes(req.resource);
    const verbMatch = rule.verbs.includes('*') || rule.verbs.includes(req.verb);
    const nameMatch =
      !rule.resourceNames || !req.resourceName || rule.resourceNames.includes(req.resourceName);

    if (groupMatch && resMatch && verbMatch && nameMatch) {
      return true;
    }
  }
  return false;
}

export function evaluatePodSecurity(
  pod: {
    spec: {
      hostPID?: boolean;
      hostNetwork?: boolean;
      securityContext?: { runAsNonRoot?: boolean; seccompProfile?: { type: string } };
      containers: Array<{
        securityContext?: {
          privileged?: boolean;
          allowPrivilegeEscalation?: boolean;
          capabilities?: { drop?: string[]; add?: string[] };
        };
      }>;
    };
  },
  level: 'privileged' | 'baseline' | 'restricted',
): { allowed: boolean; violations: string[] } {
  if (level === 'privileged') return { allowed: true, violations: [] };

  const violations: string[] = [];

  // Baseline Checks
  if (pod.spec.hostPID) violations.push('hostPID is forbidden in baseline/restricted');
  if (pod.spec.hostNetwork) violations.push('hostNetwork is forbidden in baseline/restricted');

  for (const c of pod.spec.containers) {
    if (c.securityContext?.privileged) {
      violations.push(
        `privileged container ${c.securityContext ? 'enabled' : ''} is forbidden in baseline/restricted`,
      );
    }
  }

  if (level === 'baseline') {
    return { allowed: violations.length === 0, violations };
  }

  // Restricted Checks
  if (!pod.spec.securityContext?.runAsNonRoot) {
    violations.push('runAsNonRoot must be true in restricted');
  }

  const seccompType = pod.spec.securityContext?.seccompProfile?.type;
  if (seccompType !== 'RuntimeDefault' && seccompType !== 'Localhost') {
    violations.push('seccompProfile must be RuntimeDefault or Localhost in restricted');
  }

  for (const c of pod.spec.containers) {
    if (c.securityContext?.allowPrivilegeEscalation !== false) {
      violations.push('allowPrivilegeEscalation must be false in restricted');
    }
    const droppedCaps = c.securityContext?.capabilities?.drop ?? [];
    if (!droppedCaps.includes('ALL')) {
      violations.push('capabilities.drop must contain ALL in restricted');
    }
  }

  return { allowed: violations.length === 0, violations };
}

export interface ValidatingAdmissionPolicy {
  spec: {
    failurePolicy?: 'Fail' | 'Ignore';
    matchConstraints?: {
      resourceRules?: Array<{
        apiGroups?: string[];
        apiVersions?: string[];
        operations?: string[];
        resources?: string[];
      }>;
    };
    validations: Array<{ expression: string; message?: string }>;
  };
}

export interface AdmissionRequest {
  operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'CONNECT';
  resource: { group: string; version: string; resource: string };
  namespace?: string;
  name?: string;
  object?: Record<string, unknown>;
  oldObject?: Record<string, unknown>;
  userInfo?: { username?: string; groups?: string[] };
  params?: Record<string, unknown>;
}

type CelEnv = Record<string, unknown>;
type CelExprFn = (env: CelEnv) => unknown;

type CelToken =
  | { type: 'number'; value: number; pos: number }
  | { type: 'string'; value: string; pos: number }
  | { type: 'identifier'; value: string; pos: number }
  | { type: 'operator'; value: string; pos: number }
  | { type: 'eof'; pos: number };

function tokenizeCel(expression: string): CelToken[] {
  const tokens: CelToken[] = [];
  let i = 0;
  const twoCharOps = ['||', '&&', '>=', '<=', '==', '!='];
  while (i < expression.length) {
    const ch = expression[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let start = i++;
      let value = '';
      while (i < expression.length && expression[i] !== quote) {
        if (expression[i] === '\\' && i + 1 < expression.length) {
          i++;
          const escaped = expression[i]!;
          value +=
            escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped === 'r' ? '\r' : escaped;
          i++;
        } else {
          value += expression[i]!;
          i++;
        }
      }
      if (i >= expression.length) {
        throw new Error(`Unterminated string literal at position ${start}`);
      }
      i++;
      tokens.push({ type: 'string', value, pos: start });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < expression.length && /[0-9]/.test(expression[i]!)) i++;
      if (expression[i] === '.') {
        i++;
        while (i < expression.length && /[0-9]/.test(expression[i]!)) i++;
      }
      tokens.push({ type: 'number', value: Number(expression.slice(start, i)), pos: start });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < expression.length && /[A-Za-z0-9_]/.test(expression[i]!)) i++;
      tokens.push({ type: 'identifier', value: expression.slice(start, i), pos: start });
      continue;
    }
    const two = expression.slice(i, i + 2);
    if (twoCharOps.includes(two)) {
      tokens.push({ type: 'operator', value: two, pos: i });
      i += 2;
      continue;
    }
    if ('()[].,!<>=+-*/'.includes(ch)) {
      tokens.push({ type: 'operator', value: ch, pos: i });
      i++;
      continue;
    }
    throw new Error(`Unexpected character '${ch}' at position ${i}`);
  }
  tokens.push({ type: 'eof', pos: i });
  return tokens;
}

class CelParser {
  private tokens: CelToken[];
  private index = 0;

  constructor(expression: string) {
    this.tokens = tokenizeCel(expression);
  }

  private peek(): CelToken {
    return this.tokens[this.index]!;
  }

  private next(): CelToken {
    return this.tokens[this.index++]!;
  }

  private matchOperator(value: string): boolean {
    const token = this.peek();
    if (token.type === 'operator' && token.value === value) {
      this.index++;
      return true;
    }
    return false;
  }

  private expectOperator(value: string): void {
    if (!this.matchOperator(value)) {
      throw new Error(`Expected '${value}' at position ${this.peek().pos}`);
    }
  }

  private expectIdentifier(): string {
    const token = this.next();
    if (token.type !== 'identifier') {
      throw new Error(`Expected identifier at position ${token.pos}`);
    }
    return token.value;
  }

  parse(): CelExprFn {
    const expr = this.parseOr();
    if (this.peek().type !== 'eof') {
      throw new Error(`Unexpected token at position ${this.peek().pos}`);
    }
    return expr;
  }

  private parseOr(): CelExprFn {
    let left = this.parseAnd();
    while (this.matchOperator('||')) {
      const right = this.parseAnd();
      const prev = left;
      left = (env) => Boolean(prev(env)) || Boolean(right(env));
    }
    return left;
  }

  private parseAnd(): CelExprFn {
    let left = this.parseComparison();
    while (this.matchOperator('&&')) {
      const right = this.parseComparison();
      const prev = left;
      left = (env) => Boolean(prev(env)) && Boolean(right(env));
    }
    return left;
  }

  private parseComparison(): CelExprFn {
    let left = this.parseUnary();
    const token = this.peek();
    if (token.type === 'operator' && ['==', '!=', '<', '<=', '>', '>='].includes(token.value)) {
      const op = token.value;
      this.next();
      const right = this.parseUnary();
      const prev = left;
      left = (env) => {
        const l = prev(env) as any;
        const r = right(env) as any;
        switch (op) {
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return l < r;
          case '<=':
            return l <= r;
          case '>':
            return l > r;
          case '>=':
            return l >= r;
        }
        return false;
      };
    }
    return left;
  }

  private parseUnary(): CelExprFn {
    if (this.matchOperator('!')) {
      const operand = this.parseUnary();
      return (env) => !operand(env);
    }
    return this.parsePostfix();
  }

  private parsePostfix(): CelExprFn {
    let expr = this.parsePrimary();
    while (this.matchOperator('.')) {
      const name = this.expectIdentifier();
      if (this.matchOperator('(')) {
        if (name === 'all' || name === 'exists') {
          const variable = this.expectIdentifier();
          this.expectOperator(',');
          const predicate = this.parseOr();
          this.expectOperator(')');
          const base = expr;
          const isAll = name === 'all';
          expr = (env) => {
            const value = base(env);
            if (!Array.isArray(value)) return false;
            return isAll
              ? value.every((item) => predicate({ ...env, [variable]: item }) === true)
              : value.some((item) => predicate({ ...env, [variable]: item }) === true);
          };
        } else if (name === 'size' && this.matchOperator(')')) {
          const base = expr;
          expr = (env) => {
            const value = base(env);
            if (Array.isArray(value) || typeof value === 'string') return value.length;
            if (value && typeof value === 'object') return Object.keys(value).length;
            return 0;
          };
        } else {
          throw new Error(`Unsupported CEL member function '${name}'`);
        }
      } else {
        const base = expr;
        expr = (env) => {
          const value = base(env);
          if (value === null || value === undefined || typeof value !== 'object') return undefined;
          return (value as Record<string, unknown>)[name];
        };
      }
    }
    return expr;
  }

  private parsePrimary(): CelExprFn {
    const token = this.next();
    if (token.type === 'number') return () => token.value;
    if (token.type === 'string') return () => token.value;
    if (token.type === 'identifier') {
      if (this.matchOperator('(')) {
        if (token.value === 'has') {
          const argument = this.parseOr();
          this.expectOperator(')');
          return (env) => argument(env) !== undefined;
        }
        if (token.value === 'size') {
          const argument = this.parseOr();
          this.expectOperator(')');
          return (env) => {
            const value = argument(env);
            if (Array.isArray(value) || typeof value === 'string') return value.length;
            if (value && typeof value === 'object') return Object.keys(value).length;
            return 0;
          };
        }
        throw new Error(`Unsupported CEL function '${token.value}'`);
      }
      if (token.value === 'true') return () => true;
      if (token.value === 'false') return () => false;
      if (token.value === 'null') return () => null;
      const name = token.value;
      return (env) => env[name];
    }
    if (token.type === 'operator' && token.value === '(') {
      const expr = this.parseOr();
      this.expectOperator(')');
      return expr;
    }
    throw new Error(`Unexpected token at position ${token.pos}`);
  }
}

export function evaluateCelExpression(
  expression: string,
  context: Record<string, unknown>,
): unknown {
  return new CelParser(expression).parse()(context);
}

function admissionRequestMatchesConstraints(
  req: AdmissionRequest,
  policy: ValidatingAdmissionPolicy,
): boolean {
  const rules = policy.spec.matchConstraints?.resourceRules;
  if (!rules || rules.length === 0) return true;
  return rules.some((rule) => {
    const groupMatch =
      !rule.apiGroups ||
      rule.apiGroups.includes('*') ||
      rule.apiGroups.includes(req.resource.group);
    const versionMatch =
      !rule.apiVersions ||
      rule.apiVersions.includes('*') ||
      rule.apiVersions.includes(req.resource.version);
    const operationMatch =
      !rule.operations ||
      rule.operations.includes('*') ||
      rule.operations.map((op) => op.toUpperCase()).includes(req.operation);
    const resourceMatch =
      !rule.resources ||
      rule.resources.includes('*') ||
      rule.resources.includes(req.resource.resource) ||
      rule.resources.includes(`${req.resource.resource}/*`);
    return groupMatch && versionMatch && operationMatch && resourceMatch;
  });
}

/**
 * Models in-tree ValidatingAdmissionPolicy evaluation: check matchConstraints, build the CEL
 * context (object, oldObject, request, params), then evaluate validations in order and stop at
 * the first expression whose result is not boolean true.
 */
export function evaluateAdmissionPolicy(
  req: AdmissionRequest,
  policy: ValidatingAdmissionPolicy,
): { decision: 'Admit' | 'Deny'; message?: string; failedValidationIndex?: number } {
  if (!admissionRequestMatchesConstraints(req, policy)) {
    return { decision: 'Admit' };
  }

  const evalContext: CelEnv = {
    object: req.object,
    oldObject: req.oldObject,
    request: req,
    params: req.params,
  };

  for (let i = 0; i < policy.spec.validations.length; i++) {
    const validation = policy.spec.validations[i]!;
    let result: unknown;
    try {
      result = evaluateCelExpression(validation.expression, evalContext);
    } catch (error) {
      if (policy.spec.failurePolicy === 'Ignore') continue;
      return {
        decision: 'Deny',
        message: `CEL evaluation error: ${error instanceof Error ? error.message : String(error)}`,
        failedValidationIndex: i,
      };
    }
    if (result !== true) {
      return {
        decision: 'Deny',
        message: validation.message ?? `validation ${i} failed`,
        failedValidationIndex: i,
      };
    }
  }

  return { decision: 'Admit' };
}

// ============================================================================
// 12. Extending Kubernetes: CRDs, Controller Reconcile & Finalizers
// ============================================================================

export interface ReconcileResult {
  requeue?: boolean;
  requeueAfterSeconds?: number;
}

export class ControllerReconciler<T extends K8sObject> {
  public reconcileCalls = 0;

  async reconcile(object: T, deleteHandler?: () => Promise<void>): Promise<ReconcileResult> {
    this.reconcileCalls++;

    // Deletion timestamp set
    if (object.metadata.deletionTimestamp) {
      if (object.metadata.finalizers && object.metadata.finalizers.length > 0) {
        if (deleteHandler) {
          await deleteHandler();
        }
        // Remove finalizer
        object.metadata.finalizers = [];
      }
      return { requeue: false };
    }

    // Normal reconciliation: idempotent state alignment
    return { requeue: false };
  }
}

// ============================================================================
// 13. Observability & Pod Triage Playbook
// ============================================================================

export type PodDiagnosis =
  | 'CrashLoopBackOff'
  | 'ImagePullBackOff'
  | 'Pending'
  | 'OOMKilled'
  | 'RunningHealthy';

export function diagnosePod(pod: {
  status?: {
    phase: string;
    conditions?: Array<{ type: string; status: string; reason?: string }>;
    containerStatuses?: Array<{
      ready: boolean;
      restartCount: number;
      image: string;
      imagePullPolicy?: string;
      state?: {
        waiting?: { reason: string; message?: string };
        terminated?: { exitCode: number; reason: string };
      };
    }>;
  };
}): { diagnosis: PodDiagnosis; rootCause: string } {
  const container = pod.status?.containerStatuses?.[0];

  if (
    container?.state?.waiting?.reason === 'ImagePullBackOff' ||
    container?.state?.waiting?.reason === 'ErrImagePull'
  ) {
    return {
      diagnosis: 'ImagePullBackOff',
      rootCause: `Failed to pull container image: ${container.state.waiting.message ?? 'image not found or authentication failure'}`,
    };
  }

  if (
    container?.state?.terminated?.reason === 'OOMKilled' ||
    container?.state?.terminated?.exitCode === 137
  ) {
    return {
      diagnosis: 'OOMKilled',
      rootCause:
        'Container exceeded memory limit and was killed by Linux OOM killer (exit code 137)',
    };
  }

  if (
    container?.state?.waiting?.reason === 'CrashLoopBackOff' ||
    (container && container.restartCount > 0 && !container.ready)
  ) {
    return {
      diagnosis: 'CrashLoopBackOff',
      rootCause: 'Application process crashing repeatedly with non-zero exit code during startup',
    };
  }

  if (pod.status?.phase === 'Pending') {
    const unschedulable = pod.status.conditions?.find(
      (c) => c.type === 'PodScheduled' && c.reason === 'Unschedulable',
    );
    return {
      diagnosis: 'Pending',
      rootCause: unschedulable
        ? 'Scheduling failed: insufficient node resources or untolerated taints'
        : 'Pod waiting for admission or scheduling',
    };
  }

  return {
    diagnosis: 'RunningHealthy',
    rootCause: 'Pod and containers are healthy and ready',
  };
}

// ============================================================================
// 14. Scale & API Priority and Fairness (APF)
// ============================================================================

function apfHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % 2147483647;
  }
  return hash;
}

export class ApfQueueSimulator {
  private queues: Array<{ requests: string[] }>;
  private totalQueues: number;
  private handSize: number;

  constructor(totalQueues = 64, handSize = 8) {
    this.totalQueues = totalQueues;
    this.handSize = handSize;
    this.queues = Array.from({ length: totalQueues }, () => ({ requests: [] }));
  }

  /**
   * Shuffle-sharding: hashes requester key into a hand of queues, selects queue with minimal depth.
   */
  assignQueue(requesterKey: string, requestId: string): number {
    const queueIndices: number[] = [];
    let salt = 0;

    while (queueIndices.length < this.handSize) {
      const idx = apfHash(`${requesterKey}:${salt}`) % this.totalQueues;
      if (!queueIndices.includes(idx)) {
        queueIndices.push(idx);
      }
      salt++;
    }

    // Pick queue with minimal depth
    let bestQueue = queueIndices[0]!;
    let minDepth = this.queues[bestQueue]!.requests.length;

    for (const q of queueIndices) {
      const depth = this.queues[q]!.requests.length;
      if (depth < minDepth) {
        minDepth = depth;
        bestQueue = q;
      }
    }

    this.queues[bestQueue]!.requests.push(requestId);
    return bestQueue;
  }

  getQueueDepth(index: number): number {
    return this.queues[index]?.requests.length ?? 0;
  }
}

export interface UpgradeClusterState {
  apiserverMinor: number;
  controlPlaneMembers: Array<{ name: string; healthy: boolean }>;
  workers: Array<{ name: string; kubeletMinor: number }>;
}

export interface ClusterUpgradeEvaluation {
  safe: boolean;
  error?: string;
  requiredQuorum: number;
  toleratedFailures: number;
}

/**
 * Evaluates whether a target Kubernetes minor upgrade preserves the
 * no-minor-skip rule, etcd quorum during a single-node drain, and kubelet skew <= 3.
 */
export function evaluateClusterUpgradeSafety(
  cluster: UpgradeClusterState,
  targetMinor: number,
): ClusterUpgradeEvaluation {
  const totalMembers = cluster.controlPlaneMembers.length;
  const requiredQuorum = Math.floor(totalMembers / 2) + 1;
  const toleratedFailures = Math.floor((totalMembers - 1) / 2);
  if (targetMinor > cluster.apiserverMinor + 1) {
    return {
      safe: false,
      error: 'Violation: Minor version skipping is prohibited.',
      requiredQuorum,
      toleratedFailures,
    };
  }
  const activeMembers = cluster.controlPlaneMembers.filter((member) => member.healthy).length;
  if (activeMembers - 1 < requiredQuorum) {
    return {
      safe: false,
      error: 'Unsafe: Upgrading a node would violate etcd quorum.',
      requiredQuorum,
      toleratedFailures,
    };
  }
  for (const worker of cluster.workers) {
    if (targetMinor - worker.kubeletMinor > 3) {
      return {
        safe: false,
        error: 'Violation: Worker node exceeds 3-minor-version skew.',
        requiredQuorum,
        toleratedFailures,
      };
    }
  }
  return { safe: true, requiredQuorum, toleratedFailures };
}

export interface EtcdRestorePlanInput {
  snapshotPath: string;
  dataDir: string;
  manifestsDir: string;
  backupDir: string;
  manifestPath: string;
}

export interface EtcdRestorePlan {
  safe: boolean;
  steps: string[];
  restoreArgs: string[];
  manifestHostPath: string;
}

/**
 * Builds the quiesce-restore-repoint sequence for recovering a stacked etcd member.
 */
export function planEtcdSnapshotRestore(input: EtcdRestorePlanInput): EtcdRestorePlan {
  const safe =
    input.dataDir !== '/var/lib/etcd' &&
    input.dataDir.startsWith('/var/lib/') &&
    input.manifestsDir !== input.backupDir &&
    input.manifestPath.startsWith(input.manifestsDir);
  const steps = [
    'move-control-plane-manifests-to-backup',
    'wait-for-static-pods-stopped',
    'restore-snapshot-into-new-data-dir',
    'repoint-etcd-static-pod-hostPath',
    'restore-control-plane-manifests',
    'verify-cluster-and-etcd-health',
  ];
  return {
    safe,
    steps,
    restoreArgs: ['snapshot', 'restore', input.snapshotPath, `--data-dir=${input.dataDir}`],
    manifestHostPath: input.dataDir,
  };
}
