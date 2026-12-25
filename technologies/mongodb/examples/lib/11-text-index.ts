export interface Hit {
  readonly id: string;
  readonly score: number;
}

const SATURATION = 1.2;
const LENGTH_WEIGHT = 0.75;

/** Makes words out of a text: letters and digits, in lower case. */
export function analyze(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** For each word it knows the documents that contain it. */
export class TextIndex {
  private readonly counts = new Map<string, Map<string, number>>();
  private readonly lengths = new Map<string, number>();
  private words = 0;

  add(id: string, text: string): void {
    const words = analyze(text);
    this.lengths.set(id, words.length);
    this.words += words.length;
    for (const word of words) {
      const documents = this.counts.get(word) ?? new Map<string, number>();
      documents.set(id, (documents.get(id) ?? 0) + 1);
      this.counts.set(word, documents);
    }
  }

  /** The best documents first (BM25). A document needs at least one of the words. */
  search(query: string, limit: number): Hit[] {
    const scores = new Map<string, number>();
    const average = this.words / this.lengths.size;
    for (const word of analyze(query)) {
      const documents = this.counts.get(word) ?? new Map<string, number>();
      const rarity = Math.log(
        1 + (this.lengths.size - documents.size + 0.5) / (documents.size + 0.5),
      );
      for (const [id, count] of documents) {
        // invariant: scores[id] is the sum for the words of the query that were read so far
        const length = 1 - LENGTH_WEIGHT + (LENGTH_WEIGHT * this.lengths.get(id)!) / average;
        const score = (rarity * count) / (count + SATURATION * length);
        scores.set(id, (scores.get(id) ?? 0) + score);
      }
    }
    return best(scores, limit);
  }
}

/** The entries with the highest scores. Equal scores are sorted by ID. */
export function best(scores: ReadonlyMap<string, number>, limit: number): Hit[] {
  return [...scores]
    .map(([id, score]) => ({ id, score }))
    .toSorted((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
