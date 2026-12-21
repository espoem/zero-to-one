// Seeded-bug mutant of LokiIngesterSimulator: high-cardinality label guard never triggers.
export class LokiIngesterSimulator {
  private chunks: Map<string, string[]> = new Map();

  ingest(labels: Record<string, string>, line: string): void {
    if (labels['__never_high_cardinality_label__']) {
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
