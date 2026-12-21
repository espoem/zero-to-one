import { Prng } from './prng.ts';

/* ------------------------------------------------------------------ *
 * 1. Common knowledge on a lossy chain (Halpern-Moses). Worlds are d = number of
 *    delivered messages of an alternating chain m1 (G1->G2), m2 (G2->G1), ...
 *    phi = "m1 was delivered" = (d >= 1).
 * ------------------------------------------------------------------ */
export type General = 1 | 2;

export function view(g: General, d: number): string {
  // The sender of m_{d+1} sent it (and it was lost); messages 1..d were delivered.
  const sent = [...Array(d + 2).keys()].filter(
    (i) => i >= 1 && (g === 1 ? i % 2 === 1 : i % 2 === 0),
  ).length;
  const recv = [...Array(d + 1).keys()].filter(
    (i) => i >= 1 && (g === 1 ? i % 2 === 0 : i % 2 === 1),
  ).length;
  return `${sent}/${recv}`;
}

export function knowledgeDepth(maxWorld: number): { depth: number[]; commonKnowledge: boolean[] } {
  const worlds = [...Array(maxWorld + 1).keys()];
  const sees = (g: General, w: number) => worlds.filter((x) => view(g, x) === view(g, w));
  let level = new Set(worlds.filter((w) => w >= 1)); // phi
  const depth = worlds.map(() => 0);
  const everybodyKnows = (s: Set<number>) =>
    new Set(
      worlds.filter((w) => ([1, 2] as General[]).every((g) => sees(g, w).every((x) => s.has(x)))),
    );
  for (const w of level) depth[w] = 0;
  let k = 0;
  for (;;) {
    const next = everybodyKnows(level);
    if (next.size === 0 || next.size === level.size) {
      level = next;
      break;
    }
    k++;
    for (const w of next) depth[w] = k;
    level = next;
  }
  // Common knowledge = greatest fixpoint of X = phi AND E X.
  let x = new Set(worlds.filter((w) => w >= 1));
  for (;;) {
    const nx = new Set([...everybodyKnows(x)].filter((w) => x.has(w)));
    if (nx.size === x.size) break;
    x = nx;
  }
  return { depth, commonKnowledge: worlds.map((w) => x.has(w)) };
}

/* ------------------------------------------------------------------ *
 * 2. Exhaustive valency analysis of two tiny 3-process protocols.
 * ------------------------------------------------------------------ */
export interface Proto {
  name: string;
  decide(received: ReadonlyMap<number, number>): number | undefined;
}

export const waitAll: Proto = {
  name: 'wait-all-majority',
  decide: (r) => {
    if (r.size < 3) return undefined;
    const ones = [...r.values()].filter((v) => v === 1).length;
    return ones >= 2 ? 1 : 0;
  },
};

export const waitTwoMin: Proto = {
  name: 'wait-two-min',
  decide: (r) => (r.size >= 2 ? Math.min(...r.values()) : undefined),
};

export interface Exploration {
  decisionValues: Set<number>;
  disagreementReachable: boolean;
  stuckReachable: boolean;
  states: number;
}

export function explore(proto: Proto, inputs: number[], crashed: ReadonlySet<number>): Exploration {
  const n = inputs.length;
  const seen = new Set<string>();
  const out: Exploration = {
    decisionValues: new Set(),
    disagreementReachable: false,
    stuckReachable: false,
    states: 0,
  };
  type S = { recv: Map<number, number>[]; dec: (number | undefined)[]; pending: Set<string> };
  const init: S = {
    recv: inputs.map((v, i) => new Map([[i, v]])),
    dec: inputs.map(() => undefined),
    pending: new Set(),
  };
  for (let i = 0; i < n; i++) {
    if (crashed.has(i)) continue; // initially crashed processes never send
    for (let j = 0; j < n; j++) if (j !== i) init.pending.add(`${i}>${j}`);
  }
  const decideAll = (s: S) => {
    for (let p = 0; p < n; p++) {
      if (crashed.has(p) || s.dec[p] !== undefined) continue;
      s.dec[p] = proto.decide(s.recv[p]!);
    }
  };
  decideAll(init);
  const key = (s: S) =>
    JSON.stringify([s.recv.map((m) => [...m].sort()), s.dec, [...s.pending].sort()]);
  const clone = (s: S): S => ({
    recv: s.recv.map((m) => new Map(m)),
    dec: [...s.dec],
    pending: new Set(s.pending),
  });
  const stack = [init];
  while (stack.length) {
    const s = stack.pop()!;
    const k = key(s);
    if (seen.has(k)) continue;
    seen.add(k);
    out.states++;
    const decided = s.dec.filter((d): d is number => d !== undefined);
    for (const d of decided) out.decisionValues.add(d);
    if (new Set(decided).size > 1) out.disagreementReachable = true;
    const deliverable = [...s.pending].filter((m) => !crashed.has(Number(m.split('>')[1])));
    if (deliverable.length === 0) {
      const correctUndecided = s.dec.some((d, p) => !crashed.has(p) && d === undefined);
      if (correctUndecided) out.stuckReachable = true;
      continue;
    }
    for (const m of deliverable) {
      const [from, to] = m.split('>').map(Number) as [number, number];
      const nx = clone(s);
      nx.pending.delete(m);
      nx.recv[to]!.set(from, inputs[from]!);
      decideAll(nx);
      stack.push(nx);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 3. Synchronous crash consensus needs f + 1 rounds (flood-set, exhaustive adversary).
 * ------------------------------------------------------------------ */
export interface Crash {
  proc: number;
  round: number; // 1-based round in which it crashes
  reaches: number; // bitmask of recipients that still get its round message
}

export function floodSetAgrees(inputs: number[], rounds: number, crashes: Crash[]): boolean {
  const n = inputs.length;
  const w: Set<number>[] = inputs.map((v) => new Set([v]));
  const crashRound = new Map(crashes.map((c) => [c.proc, c]));
  for (let r = 1; r <= rounds; r++) {
    const snapshot = w.map((s) => new Set(s));
    for (let p = 0; p < n; p++) {
      const c = crashRound.get(p);
      if (c && c.round < r) continue; // already dead
      for (let q = 0; q < n; q++) {
        if (q === p) continue;
        const qc = crashRound.get(q);
        if (qc && qc.round < r) continue;
        if (c && c.round === r && !((c.reaches >> q) & 1)) continue; // partial send then crash
        for (const v of snapshot[p]!) w[q]!.add(v);
      }
    }
  }
  const decisions = new Set<number>();
  for (let p = 0; p < n; p++) if (!crashRound.has(p)) decisions.add(Math.min(...w[p]!));
  return decisions.size <= 1;
}

export function allCrashPatterns(n: number, f: number, rounds: number): Crash[][] {
  const patterns: Crash[][] = [[]];
  const subsets = 1 << n;
  const rec = (start: number, cur: Crash[]) => {
    if (cur.length === f) return;
    for (let p = start; p < n; p++) {
      for (let r = 1; r <= rounds; r++) {
        for (let m = 0; m < subsets; m++) {
          const next = [...cur, { proc: p, round: r, reaches: m }];
          patterns.push(next);
          rec(p + 1, next);
        }
      }
    }
  };
  rec(0, []);
  return patterns;
}

/* ------------------------------------------------------------------ *
 * 4. Ben-Or randomized binary consensus circumvents FLP with probability 1.
 * ------------------------------------------------------------------ */
export function benOr(
  inputs: number[],
  f: number,
  crashed: ReadonlySet<number>,
  seed: number,
  maxRounds = 500,
): { decisions: Map<number, number>; rounds: number } {
  const n = inputs.length;
  const rng = new Prng(seed);
  const x = [...inputs];
  const decided = new Map<number, number>();
  const alive = [...Array(n).keys()].filter((p) => !crashed.has(p));
  const sample = <T>(xs: T[]): T[] => rng.shuffle(xs).slice(0, n - f); // adversarial-ish subset of size n - f
  for (let round = 1; round <= maxRounds; round++) {
    // Phase R: report values; propose v if a strict majority of n reports agree.
    const proposals = new Map<number, number | null>();
    for (const p of alive) {
      const got = sample(alive.map((q) => x[q]!));
      const ones = got.filter((v) => v === 1).length;
      const zeros = got.length - ones;
      proposals.set(p, ones > n / 2 ? 1 : zeros > n / 2 ? 0 : null);
    }
    // Phase P: collect proposals; decide on f + 1 matching, adopt on >= 1, else flip a coin.
    for (const p of alive) {
      const got = sample(alive.map((q) => proposals.get(q)!));
      const c1 = got.filter((v) => v === 1).length;
      const c0 = got.filter((v) => v === 0).length;
      if (c1 >= f + 1) {
        decided.set(p, decided.get(p) ?? 1);
        x[p] = 1;
      } else if (c0 >= f + 1) {
        decided.set(p, decided.get(p) ?? 0);
        x[p] = 0;
      } else if (c1 >= 1) x[p] = 1;
      else if (c0 >= 1) x[p] = 0;
      else x[p] = rng.chance(0.5) ? 1 : 0;
    }
    if (alive.every((p) => decided.has(p))) return { decisions: decided, rounds: round };
  }
  return { decisions: decided, rounds: maxRounds };
}
