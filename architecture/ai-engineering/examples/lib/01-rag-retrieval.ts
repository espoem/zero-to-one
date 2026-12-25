import assert from 'node:assert/strict';

export interface IndexedDoc {
  id: string;
  tenantId: string;
  text: string;
  embedding: readonly number[];
}

export interface RankedHit {
  id: string;
  score: number;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length > 0);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  assert.equal(a.length, b.length, 'Vector dimensions must match');
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function scoreBm25(
  docs: readonly IndexedDoc[],
  query: string,
  k1 = 1.5,
  b = 0.75,
): RankedHit[] {
  const queryTerms = Array.from(new Set(tokenize(query)));
  const tokenizedDocs = docs.map((d) => ({
    id: d.id,
    tokens: tokenize(d.text),
  }));
  const N = tokenizedDocs.length;
  if (N === 0) return [];

  const avgdl = tokenizedDocs.reduce((acc, d) => acc + d.tokens.length, 0) / N;

  const docFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let df = 0;
    for (const d of tokenizedDocs) {
      if (d.tokens.includes(term)) df++;
    }
    docFreq.set(term, df);
  }

  return tokenizedDocs
    .map((d) => {
      let score = 0;
      const dl = d.tokens.length || 1;
      for (const term of queryTerms) {
        const tf = d.tokens.filter((t) => t === term).length;
        if (tf === 0) continue;
        const df = docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const denom = tf + k1 * (1 - b + b * (dl / avgdl));
        score += idf * ((tf * (k1 + 1)) / denom);
      }
      return { id: d.id, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, bHit) => bHit.score - a.score || a.id.localeCompare(bHit.id));
}

export function scoreDense(
  docs: readonly IndexedDoc[],
  queryEmbedding: readonly number[],
): RankedHit[] {
  return docs
    .map((d) => ({ id: d.id, score: cosineSimilarity(queryEmbedding, d.embedding) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export function reciprocalRankFusion(
  rankedLists: readonly (readonly RankedHit[])[],
  k = 60,
): RankedHit[] {
  const fused = new Map<string, number>();
  for (const list of rankedLists) {
    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx];
      if (!item) continue;
      const rank = idx + 1; // 1-based ordinal rank
      fused.set(item.id, (fused.get(item.id) ?? 0) + 1 / (k + rank));
    }
  }
  return Array.from(fused.entries())
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export function postFilterSearch(
  docs: readonly IndexedDoc[],
  queryEmbedding: readonly number[],
  tenantId: string,
  globalTopK: number,
  finalK: number,
): IndexedDoc[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const globalAnn = scoreDense(docs, queryEmbedding).slice(0, globalTopK);
  const filtered: IndexedDoc[] = [];
  for (const hit of globalAnn) {
    const doc = byId.get(hit.id);
    if (doc && doc.tenantId === tenantId) {
      filtered.push(doc);
      if (filtered.length >= finalK) break;
    }
  }
  return filtered;
}

export function preFilterSearch(
  docs: readonly IndexedDoc[],
  queryEmbedding: readonly number[],
  tenantId: string,
  finalK: number,
): IndexedDoc[] {
  const scoped = docs.filter((d) => d.tenantId === tenantId);
  const byId = new Map(scoped.map((d) => [d.id, d]));
  return scoreDense(scoped, queryEmbedding)
    .slice(0, finalK)
    .map((h) => byId.get(h.id))
    .filter((d): d is IndexedDoc => d !== undefined);
}

// Ragas 0.4.4 deterministic metric formulas
export function computeFaithfulness(supportedClaims: number, totalClaims: number): number {
  if (totalClaims === 0) return 1;
  return supportedClaims / totalClaims;
}

export function computeContextRecall(
  attributableRefClaims: number,
  totalRefClaims: number,
): number {
  if (totalRefClaims === 0) return 1;
  return attributableRefClaims / totalRefClaims;
}

export function computeContextPrecisionAtK(relevanceMask: readonly (0 | 1)[]): number {
  const totalRelevant = relevanceMask.reduce<number>((sum, v) => sum + v, 0);
  if (totalRelevant === 0) return 0;
  let runningRelevant = 0;
  let weightedPrecisionSum = 0;
  for (let idx = 0; idx < relevanceMask.length; idx++) {
    const v = relevanceMask[idx] ?? 0;
    runningRelevant += v;
    if (v === 1) {
      weightedPrecisionSum += runningRelevant / (idx + 1);
    }
  }
  return weightedPrecisionSum / totalRelevant;
}

function ngramCounts(text: string, n: number): Map<string, number> {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  const tokens = tokenize(text);
  const counts = new Map<string, number>();
  for (let i = 0; i + n <= tokens.length; i++) {
    const gram = tokens.slice(i, i + n).join(' ');
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}

/** Share of the n-grams in `text` that also occur in `other`, clipped to their count there. */
function clippedOverlap(text: string, other: string, n: number): number {
  const otherCounts = ngramCounts(other, n);
  let total = 0;
  let matched = 0;
  for (const [gram, count] of ngramCounts(text, n)) {
    total += count;
    matched += Math.min(count, otherCounts.get(gram) ?? 0);
  }
  return total === 0 ? 0 : matched / total;
}

/** ROUGE-N recall against one reference. */
export function rougeNRecall(candidate: string, reference: string, n: number): number {
  return clippedOverlap(reference, candidate, n);
}

/** BLEU modified n-gram precision against one reference, without the brevity penalty. */
export function modifiedPrecision(candidate: string, reference: string, n: number): number {
  return clippedOverlap(candidate, reference, n);
}
