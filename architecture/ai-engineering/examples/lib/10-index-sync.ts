import { createHash } from 'node:crypto';

export interface SourceDocument {
  id: string;
  /** All text that is embedded, also a title or a context prefix. */
  text: string;
  /** Groups that may read the document. The order has no meaning. */
  readers: readonly string[];
}

export interface PipelineVersion {
  parser: string;
  chunker: string;
  embeddingModel: string;
}

/** What the index remembers about one document. */
export interface IndexRecord {
  /** Changes when the chunks or their vectors must be built again. */
  content: string;
  /** Changes when only the filter fields of the chunks must be written again. */
  access: string;
}

export type SyncStep =
  | { kind: 'delete'; id: string }
  | { kind: 'update-access'; id: string; access: string }
  | { kind: 'embed'; id: string; record: IndexRecord };

function sha256(parts: readonly string[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export function indexRecord(doc: SourceDocument, pipeline: PipelineVersion): IndexRecord {
  return {
    content: sha256([doc.text, pipeline.parser, pipeline.chunker, pipeline.embeddingModel]),
    access: sha256([...new Set(doc.readers)].sort()),
  };
}

/**
 * Compares the index with a complete list of the sources. The result has no step for an unchanged
 * document. Steps that remove access come first.
 */
export function planIndexSync(
  stored: ReadonlyMap<string, IndexRecord>,
  sources: ReadonlyMap<string, IndexRecord>,
  maxDeleteShare: number,
): SyncStep[] {
  const deletes: SyncStep[] = [];
  const accessUpdates: SyncStep[] = [];
  const embeds: SyncStep[] = [];
  for (const id of stored.keys()) {
    if (!sources.has(id)) deletes.push({ kind: 'delete', id });
  }
  if (deletes.length > stored.size * maxDeleteShare) {
    throw new RangeError(`refusing to delete ${deletes.length} of ${stored.size} documents`);
  }
  for (const [id, record] of sources) {
    const old = stored.get(id);
    if (old !== undefined && old.access !== record.access) {
      accessUpdates.push({ kind: 'update-access', id, access: record.access });
    }
    if (old?.content !== record.content) embeds.push({ kind: 'embed', id, record });
  }
  return [...deletes, ...accessUpdates, ...embeds];
}

/** The effect of one finished step on the records of the index. */
export function applySyncStep(index: Map<string, IndexRecord>, step: SyncStep): void {
  switch (step.kind) {
    case 'delete':
      index.delete(step.id);
      return;
    case 'update-access': {
      const old = index.get(step.id);
      if (old === undefined) throw new RangeError(`unknown document ${step.id}`);
      index.set(step.id, { content: old.content, access: step.access });
      return;
    }
    case 'embed':
      index.set(step.id, step.record);
  }
}
