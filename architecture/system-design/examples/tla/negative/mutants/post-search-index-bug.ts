// Faithful copy of milestone and PostSearchIndex from architecture/system-design/examples/lib/hello-interview-models.ts
// with one seeded bug: like() counts every like as an index write.
function milestone(likes: number): number {
  let m = 1;
  while (m * 2 <= likes) m *= 2;
  return likes <= 0 ? 0 : m;
}

export class PostSearchIndex {
  readonly #posts = new Map<string, { keywords: Set<string>; likes: number }>();
  readonly #byKeyword = new Map<string, Set<string>>();
  #indexWrites = 0;

  addPost(id: string, text: string): void {
    const keywords = new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean),
    );
    this.#posts.set(id, { keywords, likes: 0 });
    for (const kw of keywords) {
      let set = this.#byKeyword.get(kw);
      if (!set) {
        set = new Set();
        this.#byKeyword.set(kw, set);
      }
      set.add(id);
    }
  }

  like(id: string): void {
    const p = this.#posts.get(id);
    if (!p) throw new RangeError(`unknown post ${id}`);
    const before = milestone(p.likes);
    p.likes += 1;
    if (milestone(p.likes) >= before) this.#indexWrites += 1; // Seeded bug: increments on every like, not only milestone crossings.
  }

  // Index writes caused by milestone crossings only — the O(log likes) write claim.
  indexWriteCount(): number {
    return this.#indexWrites;
  }

  likesOf(id: string): number {
    return this.#posts.get(id)?.likes ?? 0;
  }

  queryTopK(keyword: string, k: number): string[] {
    const candidates = [...(this.#byKeyword.get(keyword.toLowerCase()) ?? [])];
    // Approximate ordering by milestone bucket; then expand the boundary bucket completely.
    const approx = candidates
      .map((id) => ({ id, bucket: milestone(this.likesOf(id)) }))
      .sort((x, y) => y.bucket - x.bucket || (x.id < y.id ? -1 : 1));
    const boundaryBucket = approx[Math.min(k, approx.length) - 1]?.bucket ?? 0;
    const pool = approx.filter((c) => c.bucket >= boundaryBucket).map((c) => c.id);
    return pool
      .map((id) => ({ id, likes: this.likesOf(id) }))
      .sort((x, y) => y.likes - x.likes || (x.id < y.id ? -1 : 1))
      .slice(0, k)
      .map((c) => c.id);
  }
}
