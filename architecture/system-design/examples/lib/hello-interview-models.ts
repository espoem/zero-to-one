// Module 31 — deterministic models for the Hello Interview synthesis deltas.
// Each model encodes one invariant from modules/31-canonical-designs-v-production-deltas.md.

// §1 Quick commerce: union availability over deliverable centres, atomic multi-centre basket.
export interface Centre {
  id: string;
  driveMinutes: number;
  stock: Map<string, number>;
}

export function deliverableCentres(centres: readonly Centre[], maxTravelMinutes: number): Centre[] {
  // Optimistic-radius prune happens upstream (distance); the drive-time check is authoritative here.
  return centres.filter((c) => c.driveMinutes <= maxTravelMinutes);
}

export function unionAvailability(centres: readonly Centre[], item: string): number {
  let total = 0;
  for (const c of centres) total += c.stock.get(item) ?? 0;
  return total;
}

export function placeBasketOrder(centres: Centre[], basket: ReadonlyMap<string, number>): boolean {
  for (const [item, qty] of basket) {
    if (qty <= 0) throw new RangeError(`invalid quantity for ${item}`);
    if (unionAvailability(centres, item) < qty) return false;
  }
  for (const [item, qty] of basket) {
    let remaining = qty;
    for (const c of centres) {
      if (remaining === 0) break;
      const take = Math.min(c.stock.get(item) ?? 0, remaining);
      c.stock.set(item, (c.stock.get(item) ?? 0) - take);
      remaining -= take;
    }
  }
  return true;
}

export function availabilityQueriesPerSec(
  ordersPerDay: number,
  pagesPerSession: number,
  conversion: number,
  activeSeconds: number,
): number {
  return (ordersPerDay * pagesPerSession) / conversion / activeSeconds;
}

// §2 Tinder: sorted-pair co-location makes reciprocal-swipe detection single-partition atomic.
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

export class PairMatchStore {
  readonly #likes = new Set<string>();
  readonly #matched = new Set<string>();

  swipe(actor: string, target: string, like: boolean): { matched: boolean } {
    if (actor === target) throw new RangeError('self-swipe is invalid');
    if (!like) return { matched: false };
    const key = pairKey(actor, target);
    const directed = `${actor}\u0000${target}`;
    this.#likes.add(directed);
    const reciprocal = this.#likes.has(`${target}\u0000${actor}`);
    if (reciprocal && !this.#matched.has(key)) {
      this.#matched.add(key);
      return { matched: true };
    }
    return { matched: false };
  }

  matchCount(): number {
    return this.#matched.size;
  }
}

// §3 Online judge: competition surge sizing and a language-neutral harness evaluation.
export function judgeCoresNeeded(
  concurrentSubmissions: number,
  testsPerSubmission: number,
  msPerTest: number,
  windowSeconds: number,
): number {
  const totalCpuSeconds = (concurrentSubmissions * testsPerSubmission * msPerTest) / 1000;
  return Math.ceil(totalCpuSeconds / windowSeconds);
}

export function runHarness(
  submission: (input: number[]) => number[],
  cases: readonly { input: readonly number[]; expected: readonly number[] }[],
): { passed: number; total: number } {
  let passed = 0;
  for (const c of cases) {
    const got = submission([...c.input]);
    const ok = got.length === c.expected.length && got.every((v, i) => v === c.expected[i]);
    if (ok) passed += 1;
  }
  return { passed, total: cases.length };
}

// §4 Live comments: delivery regimes with hysteresis, velocity-adaptive sampling.
export type DeliveryMode = 'push' | 'sampling' | 'snapshot';

export class LiveCommentModeSwitch {
  #mode: DeliveryMode = 'push';
  readonly samplingEnter: number;
  readonly samplingExit: number;
  readonly snapshotEnter: number;
  readonly snapshotExit: number;

  constructor(samplingEnter = 500, samplingExit = 250, snapshotEnter = 5000, snapshotExit = 2500) {
    this.samplingEnter = samplingEnter;
    this.samplingExit = samplingExit;
    this.snapshotEnter = snapshotEnter;
    this.snapshotExit = snapshotExit;
  }

  mode(): DeliveryMode {
    return this.#mode;
  }

  update(commentsPerSec: number): DeliveryMode {
    if (this.#mode === 'push' && commentsPerSec >= this.snapshotEnter) this.#mode = 'snapshot';
    else if (this.#mode === 'push' && commentsPerSec >= this.samplingEnter) this.#mode = 'sampling';
    else if (this.#mode === 'sampling' && commentsPerSec >= this.snapshotEnter)
      this.#mode = 'snapshot';
    else if (this.#mode === 'sampling' && commentsPerSec < this.samplingExit) this.#mode = 'push';
    else if (this.#mode === 'snapshot' && commentsPerSec < this.samplingExit) this.#mode = 'push';
    else if (this.#mode === 'snapshot' && commentsPerSec < this.snapshotExit)
      this.#mode = 'sampling';
    return this.#mode;
  }
}

export function samplingKeepRate(velocityPerSec: number, targetReadablePerSec: number): number {
  if (velocityPerSec <= 0) return 1;
  return Math.min(1, targetReadablePerSec / velocityPerSec);
}

// §5 Post search: power-of-two score milestones + bucket-complete over-fetch and exact re-rank.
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
    if (milestone(p.likes) !== before) this.#indexWrites += 1;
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

// §6 RAP: bucket pruning, Bloom-style activity pruning, then exact resolution.
export function rapPruneChain(
  filesPerDay: number,
  days: number,
  buckets: number,
  activeDays: number,
): { candidates: number; afterBucket: number; afterBloom: number } {
  const candidates = filesPerDay * days;
  const afterBucket = Math.ceil(candidates / buckets);
  return {
    candidates,
    afterBucket,
    afterBloom: Math.min(afterBucket, activeDays * Math.ceil(filesPerDay / buckets)),
  };
}

export function rapResolve(
  index: ReadonlyMap<string, readonly { file: number; rows: readonly number[] }[]>,
  key: string,
): { rows: number; storageReads: number } {
  const hits = index.get(key) ?? [];
  // One ranged read per containing file; no whole-file scans.
  return { rows: hits.reduce((n, h) => n + h.rows.length, 0), storageReads: hits.length };
}

// §7 Figma simplified CRDT: arrival-order LWW registers, parent-as-property, cycle rejection.
export function fractionalBetween(a: number, b: number): number {
  if (!(a >= 0 && a < b && b <= 1)) throw new RangeError(`invalid position bounds ${a}, ${b}`);
  return (a + b) / 2;
}

export class SimplifiedDoc {
  readonly #props = new Map<string, Map<string, unknown>>();
  readonly #parent = new Map<string, string>();

  setProperty(objectId: string, property: string, value: unknown): void {
    let obj = this.#props.get(objectId);
    if (!obj) {
      obj = new Map();
      this.#props.set(objectId, obj);
    }
    obj.set(property, value);
  }

  getProperty(objectId: string, property: string): unknown {
    return this.#props.get(objectId)?.get(property);
  }

  // Returns false (server reject) when the new parent would create a cycle.
  trySetParent(child: string, parent: string): boolean {
    let cursor: string | undefined = parent;
    const seen = new Set<string>();
    while (cursor !== undefined) {
      if (cursor === child) return false;
      if (seen.has(cursor)) return false;
      seen.add(cursor);
      cursor = this.#parent.get(cursor);
    }
    this.#parent.set(child, parent);
    return true;
  }

  parentOf(objectId: string): string | undefined {
    return this.#parent.get(objectId);
  }
}

// §8 Shopify pool: bounded units, derived expiry, disjoint claims (SKIP LOCKED semantics).
interface PoolUnit {
  id: number;
  expiresAt: number;
}

export class ReservationPool {
  readonly #units: PoolUnit[] = [];
  #nextId = 1;
  readonly cap: number;
  readonly holdMs: number;

  constructor(cap: number, holdMs: number) {
    if (cap <= 0) throw new RangeError('cap must be positive');
    this.cap = cap;
    this.holdMs = holdMs;
  }

  size(now: number): number {
    void now;
    return this.#units.length;
  }

  available(now: number): number {
    return this.#units.filter((u) => u.expiresAt <= now).length;
  }

  // Claims qty distinct units or returns null; refills inline up to cap when short.
  claim(qty: number, now: number): number[] | null {
    if (qty <= 0) throw new RangeError('qty must be positive');
    const free = this.#units.filter((u) => u.expiresAt <= now);
    if (free.length < qty) {
      const refill = Math.min(this.cap - this.#units.length, qty - free.length);
      for (let i = 0; i < refill; i += 1) {
        this.#units.push({ id: this.#nextId, expiresAt: 0 });
        this.#nextId += 1;
      }
    }
    const available = this.#units.filter((u) => u.expiresAt <= now);
    if (available.length < qty) return null;
    const claimed = available.slice(0, qty);
    for (const u of claimed) u.expiresAt = now + this.holdMs;
    return claimed.map((u) => u.id);
  }
}
