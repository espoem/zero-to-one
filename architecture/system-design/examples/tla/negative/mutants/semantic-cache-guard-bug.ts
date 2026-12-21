// Faithful copy of SemanticCacheGuard from architecture/system-design/examples/lib/reliable-ai-core.ts
// with one seeded bug: revokeByProvenance() increments revoked but never sets entry.poisoned.
import {
  areSemanticSlotsEquivalent,
  buildExactCachePayload,
  cosineSimilarity,
  extractSemanticSlots,
  type CacheProvenance,
  type SemanticCacheConfig,
  type SemanticCacheEntry,
  type SemanticCacheLookupRequest,
  type SemanticCacheLookupResult,
} from '../../../lib/reliable-ai-core.ts';

export class SemanticCacheGuard<T> {
  private readonly similarityThreshold: number;
  private readonly defaultTtlMs: number;
  private readonly nowMs: () => number;
  private readonly validateOnRead?: (value: T) => boolean;
  private readonly exactKeyHasher: (payload: string) => string;
  private readonly exactIndex = new Map<string, SemanticCacheEntry<T>>();
  private readonly entries: SemanticCacheEntry<T>[] = [];

  constructor(
    config: SemanticCacheConfig<T>,
    exactKeyHasher: (payload: string) => string = (payload) => payload,
  ) {
    if (config.similarityThreshold < -1 || config.similarityThreshold > 1) {
      throw new RangeError('similarityThreshold must be in [-1, 1]');
    }
    this.similarityThreshold = config.similarityThreshold;
    this.defaultTtlMs = config.defaultTtlMs;
    this.nowMs = config.nowMs ?? (() => 0);
    this.validateOnRead = config.validateOnRead;
    this.exactKeyHasher = exactKeyHasher;
  }

  public put(
    req: SemanticCacheLookupRequest,
    value: T,
    ttlMs = this.defaultTtlMs,
  ): SemanticCacheEntry<T> {
    const now = this.nowMs();
    const exactKey = this.exactKeyHasher(buildExactCachePayload(req.queryText, req.provenance));
    const entry: SemanticCacheEntry<T> = {
      exactKey,
      queryText: req.queryText,
      embedding: [...req.embedding],
      slots: extractSemanticSlots(req.queryText),
      provenance: { ...req.provenance },
      value,
      createdAtMs: now,
      expiresAtMs: now + ttlMs,
      poisoned: false,
    };
    this.exactIndex.set(exactKey, entry);
    const existingIdx = this.entries.findIndex((e) => e.exactKey === exactKey);
    if (existingIdx >= 0) {
      this.entries[existingIdx] = entry;
    } else {
      this.entries.push(entry);
    }
    return entry;
  }

  public revokeByProvenance(filter: Partial<CacheProvenance>): number {
    let revoked = 0;
    for (const entry of this.entries) {
      const matches =
        (filter.tenantId === undefined || entry.provenance.tenantId === filter.tenantId) &&
        (filter.promptVersion === undefined ||
          entry.provenance.promptVersion === filter.promptVersion) &&
        (filter.modelId === undefined || entry.provenance.modelId === filter.modelId) &&
        (filter.schemaHash === undefined || entry.provenance.schemaHash === filter.schemaHash) &&
        (filter.locale === undefined || entry.provenance.locale === filter.locale);
      if (matches && !entry.poisoned) {
        // Seeded bug: does not mark matching entries poisoned.
        revoked++;
      }
    }
    return revoked;
  }

  public lookup(
    req: SemanticCacheLookupRequest,
    options?: { unsafeNaiveCosineOnly?: boolean },
  ): SemanticCacheLookupResult<T> {
    const now = this.nowMs();

    // Counterexample mode: demonstrates the classic Semantic Cache False-Hit / Cross-Tenant Poisoning bug
    if (options?.unsafeNaiveCosineOnly) {
      let bestEntry: SemanticCacheEntry<T> | undefined;
      let bestSim = -1;
      for (const entry of this.entries) {
        if (now >= entry.expiresAtMs) continue;
        const sim = cosineSimilarity(req.embedding, entry.embedding);
        if (sim >= this.similarityThreshold && sim > bestSim) {
          bestSim = sim;
          bestEntry = entry;
        }
      }
      if (bestEntry) {
        return {
          hit: true,
          matchType: 'SEMANTIC',
          similarity: Number(bestSim.toFixed(6)),
          value: bestEntry.value,
        };
      }
      return { hit: false, matchType: 'MISS', similarity: 0 };
    }

    // 1. Exact cache lookup (scoped by full provenance tuple)
    const exactKey = this.exactKeyHasher(buildExactCachePayload(req.queryText, req.provenance));
    const exactEntry = this.exactIndex.get(exactKey);
    if (exactEntry && now < exactEntry.expiresAtMs && !exactEntry.poisoned) {
      if (this.validateOnRead && !this.validateOnRead(exactEntry.value)) {
        return {
          hit: false,
          matchType: 'MISS',
          similarity: 1,
          rejectedReason: 'READ_GUARDRAIL_FAILED',
        };
      }
      return {
        hit: true,
        matchType: 'EXACT',
        similarity: 1,
        value: exactEntry.value,
      };
    }

    // 2. Guarded semantic lookup: conjunctive predicate across provenance + similarity + slot equivalence + read validation
    const reqSlots = extractSemanticSlots(req.queryText);
    let bestEntry: SemanticCacheEntry<T> | undefined;
    let bestSim = -1;
    let nearestRejectedReason: string | undefined;
    let nearestRejectedSim = -1;

    for (const entry of this.entries) {
      if (now >= entry.expiresAtMs || entry.poisoned) continue;

      const sim = cosineSimilarity(req.embedding, entry.embedding);
      if (sim < this.similarityThreshold) continue;

      if (entry.provenance.tenantId !== req.provenance.tenantId) {
        if (sim > nearestRejectedSim) {
          nearestRejectedSim = sim;
          nearestRejectedReason = 'CROSS_TENANT_ISOLATION_REJECTED';
        }
        continue;
      }

      if (
        entry.provenance.promptVersion !== req.provenance.promptVersion ||
        entry.provenance.modelId !== req.provenance.modelId ||
        entry.provenance.schemaHash !== req.provenance.schemaHash ||
        entry.provenance.locale !== req.provenance.locale
      ) {
        if (sim > nearestRejectedSim) {
          nearestRejectedSim = sim;
          nearestRejectedReason = 'PROVENANCE_MISMATCH_REJECTED';
        }
        continue;
      }

      if (!areSemanticSlotsEquivalent(reqSlots, entry.slots)) {
        if (sim > nearestRejectedSim) {
          nearestRejectedSim = sim;
          nearestRejectedReason = 'SEMANTIC_SLOT_MISMATCH_REJECTED';
        }
        continue;
      }

      if (this.validateOnRead && !this.validateOnRead(entry.value)) {
        if (sim > nearestRejectedSim) {
          nearestRejectedSim = sim;
          nearestRejectedReason = 'READ_GUARDRAIL_FAILED';
        }
        continue;
      }

      if (sim > bestSim) {
        bestSim = sim;
        bestEntry = entry;
      }
    }

    if (bestEntry) {
      return {
        hit: true,
        matchType: 'SEMANTIC',
        similarity: Number(bestSim.toFixed(6)),
        value: bestEntry.value,
      };
    }

    return {
      hit: false,
      matchType: 'MISS',
      similarity: nearestRejectedSim > 0 ? Number(nearestRejectedSim.toFixed(6)) : 0,
      rejectedReason: nearestRejectedReason,
    };
  }
}
