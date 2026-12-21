export interface MetricSample {
  name: string;
  labels: Record<string, string>;
  value: number;
  timestamp: number;
}

export interface W3CTraceParent {
  version: string;
  traceId: string;
  spanId: string;
  traceFlags: string;
}

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: 'INTERNAL' | 'SERVER' | 'CLIENT' | 'PRODUCER' | 'CONSUMER';
  startTime: number;
  endTime?: number;
  attributes: Record<string, string | number | boolean>;
  status: { code: 'UNSET' | 'OK' | 'ERROR'; message?: string };
}

export class CardinalityEngine {
  static calculateCardinality(labelSets: Record<string, string[]>): number {
    let total = 1;
    for (const values of Object.values(labelSets)) {
      total *= values.length;
    }
    return total;
  }
}

export class W3CTraceContextParser {
  static parseTraceParent(header: string): W3CTraceParent {
    const parts = header.split('-');
    if (parts.length !== 4) {
      throw new Error(`Invalid traceparent parts count: ${parts.length}`);
    }
    const [version, traceId, spanId, traceFlags] = parts;
    if (!version || version.length !== 2 || !/^[0-9a-f]{2}$/.test(version)) {
      throw new Error(`Invalid version: ${version}`);
    }
    if (version === 'ff') {
      throw new Error('Version ff is forbidden');
    }
    if (!traceId || traceId.length !== 32 || !/^[0-9a-f]{32}$/.test(traceId)) {
      throw new Error(`Invalid traceId: ${traceId}`);
    }
    if (traceId === '00000000000000000000000000000000') {
      throw new Error('All-zero traceId is invalid');
    }
    if (!spanId || spanId.length !== 16 || !/^[0-9a-f]{16}$/.test(spanId)) {
      throw new Error(`Invalid spanId: ${spanId}`);
    }
    if (spanId === '0000000000000000') {
      throw new Error('All-zero spanId is invalid');
    }
    if (!traceFlags || traceFlags.length !== 2 || !/^[0-9a-f]{2}$/.test(traceFlags)) {
      throw new Error(`Invalid traceFlags: ${traceFlags}`);
    }
    return { version, traceId, spanId, traceFlags };
  }

  static serializeTraceParent(tp: W3CTraceParent): string {
    return `${tp.version}-${tp.traceId}-${tp.spanId}-${tp.traceFlags}`;
  }
}

export class PromQLEngine {
  static rate(
    samples: { timestamp: number; value: number }[],
    rangeSeconds: number,
    scrapeIntervalSeconds: number = 15,
  ): number | null {
    if (rangeSeconds < 2 * scrapeIntervalSeconds || samples.length < 2) {
      return null;
    }
    let totalDelta = 0;
    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1]!;
      const curr = samples[i]!;
      let diff = curr.value - prev.value;
      if (diff < 0) {
        // Reset: the counter restarted at 0 and reached curr.value.
        diff = curr.value;
      }
      totalDelta += diff;
    }
    return totalDelta / rangeSeconds;
  }

  static matchBinary(
    left: InstantSample[],
    right: InstantSample[],
    options: VectorMatchOptions = {},
  ): InstantSample[] {
    const key = (labels: Record<string, string>): string => {
      const keys = options.on
        ? [...options.on]
        : Object.keys(labels).filter((k) => !(options.ignoring ?? []).includes(k));
      return keys
        .sort()
        .map((k) => `${k}=${labels[k] ?? ''}`)
        .join('\u0000');
    };
    const rightByKey = new Map<string, InstantSample[]>();
    for (const sample of right) {
      const k = key(sample.labels);
      const group = rightByKey.get(k) ?? [];
      group.push(sample);
      rightByKey.set(k, group);
    }
    const result: InstantSample[] = [];
    for (const l of left) {
      const matches = rightByKey.get(key(l.labels)) ?? [];
      if (matches.length === 0) continue;
      if (matches.length > 1 && options.groupLeft !== true) {
        throw new Error('Many-to-many matching not allowed: duplicate right-hand series');
      }
      if (matches.length > 1) {
        throw new Error('group_left requires a unique right-hand match');
      }
      const match = matches[0]!;
      const labels: Record<string, string> = { ...l.labels };
      for (const label of options.groupLeftLabels ?? []) {
        if (match.labels[label] !== undefined) labels[label] = match.labels[label]!;
      }
      result.push({ labels, value: l.value * match.value });
    }
    return result;
  }
}

export interface InstantSample {
  labels: Record<string, string>;
  value: number;
}

export interface VectorMatchOptions {
  on?: string[];
  ignoring?: string[];
  groupLeft?: boolean;
  groupLeftLabels?: string[];
}

export class ErrorBudgetEngine {
  static calculateBurnRate(errorRate: number, slo: number): number {
    const errorBudget = 1 - slo;
    if (errorBudget <= 0) return 0;
    return errorRate / errorBudget;
  }

  static availabilitySli(goodEvents: number, totalEvents: number): number {
    if (totalEvents <= 0) return 0;
    return goodEvents / totalEvents;
  }

  static evaluateBurnRateAlert(
    errorRate5m: number,
    errorRate1h: number,
    slo: number,
  ): { firing1h: boolean; firing5m: boolean; pagerTriggered: boolean } {
    const budget = 1 - slo;
    const burn1h = errorRate1h / budget;
    const burn5m = errorRate5m / budget;
    const firing1h = burn1h >= 14.4;
    const firing5m = burn5m >= 6;
    return {
      firing1h,
      firing5m,
      pagerTriggered: firing1h || firing5m,
    };
  }
}

export class LokiIngesterSimulator {
  private chunks: Map<string, string[]> = new Map();

  ingest(labels: Record<string, string>, line: string): void {
    if (labels['user_id'] || labels['ip'] || labels['request_id']) {
      throw new Error(
        'High cardinality label explosion in stream selector. Use structured metadata instead.',
      );
    }
    const key = Object.entries(labels)
      .sort()
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    const list = this.chunks.get(key) || [];
    list.push(line);
    this.chunks.set(key, list);
  }

  ingestWithMetadata(
    labels: Record<string, string>,
    _metadata: Record<string, string>,
    line: string,
  ): void {
    this.ingest(labels, line);
  }

  getStreamCount(): number {
    return this.chunks.size;
  }

  getLineCount(labels: Record<string, string>): number {
    const key = Object.entries(labels)
      .sort()
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return this.chunks.get(key)?.length ?? 0;
  }
}

export class LokiLogQL {
  static evaluateLineFilter(line: string, expression: string): boolean {
    const match = expression.trim().match(/^(\|=|!=|\|~)\s*"((?:\\.|[^"\\])*)"$/);
    if (!match) throw new Error(`Unsupported LogQL line filter: ${expression}`);
    const [, operator, raw] = match;
    const value = raw!.replace(/\\"/g, '"');
    if (operator === '|=') return line.includes(value);
    if (operator === '!=') return !line.includes(value);
    return new RegExp(value).test(line);
  }
}

export class ConsistentHashRing {
  private ring: Map<number, string> = new Map();
  private nodes: string[] = [];

  addNode(node: string): void {
    this.nodes.push(node);
    for (let i = 0; i < 100; i++) {
      const hash = this.hash(`${node}-${i}`);
      this.ring.set(hash, node);
    }
  }

  getNode(key: string): string | null {
    if (this.ring.size === 0) return null;
    const hash = this.hash(key);
    const sortedKeys = Array.from(this.ring.keys()).sort((a, b) => a - b);
    for (const h of sortedKeys) {
      if (hash <= h) {
        return this.ring.get(h)!;
      }
    }
    return this.ring.get(sortedKeys[0]!)!;
  }

  private hash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}

export function validateDashboardSchema(dashboard: any): boolean {
  if (!dashboard || typeof dashboard !== 'object') return false;
  if (!dashboard.title || typeof dashboard.title !== 'string') return false;
  if (!Array.isArray(dashboard.panels)) return false;
  return true;
}

export class ESQLSimulator {
  static execute(events: Record<string, any>[], query: string): Record<string, any>[] {
    if (query.includes('STATS')) {
      const counts: Record<string, number> = {};
      for (const ev of events) {
        const svc = ev['service'] || 'unknown';
        counts[svc] = (counts[svc] || 0) + 1;
      }
      return Object.entries(counts).map(([service, count]) => ({ service, count }));
    }
    return events;
  }
}

export class CardinalityGovernanceEngine {
  static checkSeriesLimit(seriesCount: number, limit: number = 100000): boolean {
    if (seriesCount > limit) {
      throw new Error(
        `Series limit exceeded: ${seriesCount} > ${limit}. Cardinality governance rejected.`,
      );
    }
    return true;
  }
}

export class CollectorPipelineSimulator {
  static process(spans: Span[], memoryLimitBytes: number, currentMemoryBytes: number): Span[] {
    if (currentMemoryBytes > memoryLimitBytes) {
      throw new Error('Memory limiter exceeded threshold. Dropping spans / shedding load.');
    }
    return spans;
  }

  static dropByAttribute(
    spans: Span[],
    attribute: string,
    value: string | number | boolean,
  ): Span[] {
    return spans.filter((span) => span.attributes[attribute] !== value);
  }

  static validatePipelineStages(stages: string[]): boolean {
    if (stages.length < 2) return false;
    if (stages[0] !== 'receiver' || stages[stages.length - 1] !== 'exporter') return false;
    const limiter = stages.indexOf('memory_limiter');
    if (limiter === -1) return true;
    const processor = stages.findIndex(
      (stage) => stage !== 'receiver' && stage !== 'memory_limiter' && stage !== 'exporter',
    );
    return processor === -1 || limiter < processor;
  }
}

export class TSDBCompactor {
  static compactBlocks(blocks: { minTime: number; maxTime: number; samples: number }[]): {
    minTime: number;
    maxTime: number;
    samples: number;
  } {
    const minTime = Math.min(...blocks.map((b) => b.minTime));
    const maxTime = Math.max(...blocks.map((b) => b.maxTime));
    const totalSamples = blocks.reduce((acc, b) => acc + b.samples, 0);
    return { minTime, maxTime, samples: totalSamples };
  }
}

export class NativeHistogram {
  static evaluate(buckets: { upperBound: number; count: number }[], quantile: number): number {
    const total = buckets.reduce((acc, b) => acc + b.count, 0);
    const target = total * quantile;
    let cumulative = 0;
    for (const b of buckets) {
      cumulative += b.count;
      if (cumulative >= target) {
        return b.upperBound;
      }
    }
    return buckets[buckets.length - 1]?.upperBound || 0;
  }

  static aggregateRates(shards: { le: number; rate: number }[][]): { le: number; rate: number }[] {
    const totals = new Map<number, number>();
    for (const shard of shards) {
      for (const bucket of shard) {
        totals.set(bucket.le, (totals.get(bucket.le) ?? 0) + bucket.rate);
      }
    }
    return [...totals.entries()].sort((a, b) => a[0] - b[0]).map(([le, rate]) => ({ le, rate }));
  }
}

export class SpanBuilder {
  private attributes: Record<string, string | number | boolean> = {};
  private status: Span['status'] = { code: 'UNSET' };
  private endTime?: number;
  private readonly name: string;
  private readonly kind: Span['kind'];
  private readonly startTime: number;

  constructor(name: string, kind: Span['kind'], startTime: number) {
    this.name = name;
    this.kind = kind;
    this.startTime = startTime;
  }

  setAttribute(key: string, value: string | number | boolean): this {
    this.attributes[key] = value;
    return this;
  }

  setStatus(code: Span['status']['code'], message?: string): this {
    this.status = message === undefined ? { code } : { code, message };
    return this;
  }

  end(endTime: number): this {
    this.endTime = endTime;
    return this;
  }

  build(traceId: string, spanId: string): Span {
    const span: Span = {
      traceId,
      spanId,
      name: this.name,
      kind: this.kind,
      startTime: this.startTime,
      attributes: { ...this.attributes },
      status: { ...this.status },
    };
    if (this.endTime !== undefined) span.endTime = this.endTime;
    return span;
  }
}

export function spanDuration(span: Span): number {
  return (span.endTime ?? span.startTime) - span.startTime;
}

export interface RelabelRule {
  action: 'keep' | 'drop' | 'replace';
  sourceLabel?: string;
  regex: RegExp;
  replacement?: string;
  targetLabel?: string;
}

export function applyRelabelRules(
  labels: Record<string, string>,
  rules: RelabelRule[],
): Record<string, string> | null {
  let current: Record<string, string> = { ...labels };
  for (const rule of rules) {
    const source = rule.sourceLabel ? (current[rule.sourceLabel] ?? '') : '';
    const matched = rule.regex.test(source);
    if (rule.action === 'keep' && !matched) return null;
    if (rule.action === 'drop' && matched) return null;
    if (rule.action === 'replace' && rule.targetLabel && matched) {
      current[rule.targetLabel] = source.replace(rule.regex, rule.replacement ?? '$1');
    }
  }
  return current;
}

export class TSDBHead {
  private lastTimestamp: number | null = null;

  append(timestamp: number, _value: number): void {
    if (this.lastTimestamp !== null && timestamp < this.lastTimestamp) {
      throw new Error(`Out-of-order sample rejected: ${timestamp} < ${this.lastTimestamp}`);
    }
    this.lastTimestamp = timestamp;
  }

  getLatestTimestamp(): number | null {
    return this.lastTimestamp;
  }
}

export type AlertState = 'INACTIVE' | 'PENDING' | 'FIRING';

export class RuleEvaluator {
  private state: AlertState = 'INACTIVE';
  private pendingSince: number | null = null;
  private readonly forSeconds: number;

  constructor(forSeconds: number) {
    this.forSeconds = forSeconds;
  }

  evaluate(active: boolean, now: number): AlertState {
    if (!active) {
      this.state = 'INACTIVE';
      this.pendingSince = null;
      return this.state;
    }
    if (this.state === 'INACTIVE') {
      this.state = 'PENDING';
      this.pendingSince = now;
    }
    if (
      this.state === 'PENDING' &&
      this.pendingSince !== null &&
      now - this.pendingSince >= this.forSeconds
    ) {
      this.state = 'FIRING';
    }
    return this.state;
  }
}

export interface InhibitionRule {
  sourceMatchers: Record<string, string>;
  targetMatchers: Record<string, string>;
  equalLabels: string[];
}

function labelsMatch(labels: Record<string, string>, matchers: Record<string, string>): boolean {
  return Object.entries(matchers).every(([k, v]) => labels[k] === v);
}

export class MimirTenantStore {
  private readonly tenants = new Map<string, Set<string>>();

  ingest(tenant: string, seriesKey: string): void {
    const series = this.tenants.get(tenant) ?? new Set<string>();
    series.add(seriesKey);
    this.tenants.set(tenant, series);
  }

  query(tenant: string): string[] {
    return [...(this.tenants.get(tenant) ?? [])].sort();
  }
}

export class TraceQL {
  static matchesAttribute(
    span: { attributes: Record<string, unknown> },
    attribute: string,
    operator: '=' | '!=' | '>=' | '<=' | '>' | '<',
    value: number | string | boolean,
  ): boolean {
    const actual = span.attributes[attribute];
    if (typeof actual === 'number' && typeof value === 'number') {
      if (operator === '=') return actual === value;
      if (operator === '!=') return actual !== value;
      if (operator === '>=') return actual >= value;
      if (operator === '<=') return actual <= value;
      if (operator === '>') return actual > value;
      return actual < value;
    }
    if (operator === '=') return actual === value;
    if (operator === '!=') return actual !== value;
    throw new Error(`Unsupported operator ${operator} for non-numeric attribute`);
  }
}

export function deduplicateHaSeries(
  series: { labels: Record<string, string> }[],
): { labels: Record<string, string> }[] {
  const seen = new Set<string>();
  const result: { labels: Record<string, string> }[] = [];
  for (const entry of series) {
    const labels = Object.fromEntries(
      Object.entries(entry.labels).filter(([key]) => key !== 'replica'),
    );
    const signature = Object.entries(labels)
      .sort()
      .map(([k, v]) => `${k}=${v}`)
      .join('\u0000');
    if (!seen.has(signature)) {
      seen.add(signature);
      result.push({ labels });
    }
  }
  return result;
}

export class ExemplarLink {
  static extractTraceId(sample: { exemplar?: { traceId?: string } }): string | null {
    const traceId = sample.exemplar?.traceId;
    return typeof traceId === 'string' && /^[0-9a-f]{32}$/.test(traceId) ? traceId : null;
  }
}

export class EdotMapper {
  static toDocument(span: Span): Record<string, unknown> {
    return {
      'trace.id': span.traceId,
      'span.id': span.spanId,
      'service.name': span.attributes['service.name'] ?? 'unknown',
      name: span.name,
      status: span.status.code,
    };
  }
}

export class ElasticMappingGuard {
  static validateFieldCount(fieldCount: number, limit: number = 1000): boolean {
    if (fieldCount > limit) {
      throw new Error(`Mapping limit exceeded: ${fieldCount} > ${limit}`);
    }
    return true;
  }
}

export class KibanaTaskQueue {
  static isSaturated(queueSize: number, capacity: number = 10000): boolean {
    return queueSize > capacity;
  }
}

export interface SamplingTrace {
  id: string;
  isError: boolean;
}

export class SamplingPlanner {
  private static hash(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  static selectHead(traces: SamplingTrace[], percentage: number): SamplingTrace[] {
    const threshold = Math.min(100, Math.max(0, percentage * 100));
    return traces.filter((trace) => SamplingPlanner.hash(trace.id) % 100 < threshold);
  }

  static selectTail(
    traces: SamplingTrace[],
    percentage: number,
    keepErrors: boolean,
  ): SamplingTrace[] {
    const threshold = Math.min(100, Math.max(0, percentage * 100));
    return traces.filter(
      (trace) => (keepErrors && trace.isError) || SamplingPlanner.hash(trace.id) % 100 < threshold,
    );
  }
}

export class MetaMonitoring {
  static evaluateTargets(targets: { name: string; up: boolean }[]): {
    up: number;
    down: number;
    healthy: boolean;
  } {
    const up = targets.filter((t) => t.up).length;
    return { up, down: targets.length - up, healthy: up === targets.length };
  }
}

export interface CorrelatedLogRecord {
  message: string;
  fields: Record<string, string | number | boolean>;
}

export function correlateLogRecord(
  record: { message: string; fields?: Record<string, string | number | boolean> },
  context: { traceId?: string; spanId?: string } | undefined,
): CorrelatedLogRecord {
  const fields: Record<string, string | number | boolean> = record.fields
    ? { ...record.fields }
    : {};
  if (context?.traceId) {
    fields['trace_id'] = context.traceId;
  }
  if (context?.spanId) {
    fields['span_id'] = context.spanId;
  }
  return { message: record.message, fields };
}

export class AlertmanagerRouter {
  static route(
    alert: { labels: Record<string, string>; severity: string },
    receivers: string[],
  ): string {
    if (alert.labels['team'] === 'payment') {
      return 'pager-payment-team';
    }
    return receivers[0] || 'default-receiver';
  }

  static validateInhibitionRule(rule: InhibitionRule): void {
    const sourceKeys = Object.keys(rule.sourceMatchers).sort();
    const targetKeys = Object.keys(rule.targetMatchers).sort();
    const identical =
      sourceKeys.length === targetKeys.length &&
      sourceKeys.every(
        (key, index) =>
          key === targetKeys[index] && rule.sourceMatchers[key] === rule.targetMatchers[key],
      );
    if (identical) {
      throw new Error('Self-inhibition detected: source and target matchers are identical.');
    }
  }

  static inhibits(
    source: Record<string, string>,
    target: Record<string, string>,
    rule: InhibitionRule,
  ): boolean {
    AlertmanagerRouter.validateInhibitionRule(rule);
    return (
      labelsMatch(source, rule.sourceMatchers) &&
      labelsMatch(target, rule.targetMatchers) &&
      rule.equalLabels.every(
        (label) => source[label] !== undefined && source[label] === target[label],
      )
    );
  }

  static deadManTriggered(lastHeartbeat: number | null, now: number, maxSilence: number): boolean {
    return lastHeartbeat === null || now - lastHeartbeat > maxSilence;
  }
}
