import { Prng } from './prng.ts';

/* ------------------------------------------------------------------ *
 * 1. At-most-once RPC over a network that drops, delays and duplicates.
 * ------------------------------------------------------------------ */
export interface Req {
  client: number;
  seq: number;
  ack: number; // client has received replies for every seq <= ack
}

export type Reply = { seq: number; value: number | 'STALE' };

export class CounterServer {
  counter = 0;
  executions = 0;
  private done = new Map<string, number>(); // `${client}:${seq}` -> cached result
  private watermark = new Map<number, number>(); // client -> highest GC'd seq
  private readonly mode: 'none' | 'dedupe' | 'dedupe-gc-naive' | 'dedupe-gc-watermark';
  constructor(mode: 'none' | 'dedupe' | 'dedupe-gc-naive' | 'dedupe-gc-watermark') {
    this.mode = mode;
  }

  handle(r: Req): Reply {
    if (this.mode === 'none') return { seq: r.seq, value: this.execute() };
    const key = `${r.client}:${r.seq}`;
    const cached = this.done.get(key);
    if (cached !== undefined) return { seq: r.seq, value: cached };
    if (this.mode === 'dedupe-gc-watermark' && r.seq <= (this.watermark.get(r.client) ?? 0)) {
      return { seq: r.seq, value: 'STALE' }; // answer was already acknowledged: never re-execute
    }
    const value = this.execute();
    this.done.set(key, value);
    if (this.mode === 'dedupe-gc-naive' || this.mode === 'dedupe-gc-watermark') {
      for (let s = (this.watermark.get(r.client) ?? 0) + 1; s <= r.ack; s++)
        this.done.delete(`${r.client}:${s}`);
      this.watermark.set(r.client, Math.max(this.watermark.get(r.client) ?? 0, r.ack));
    }
    return { seq: r.seq, value };
  }

  tableSize(): number {
    return this.done.size;
  }

  private execute(): number {
    this.executions++;
    return ++this.counter;
  }
}

export interface Net {
  loss: number;
  dup: number;
  maxDelay: number;
}

/** Runs one sequential client issuing `ops` increments; returns the server and the number of requests sent. */
export function runRpc(
  mode: ConstructorParameters<typeof CounterServer>[0],
  ops: number,
  net: Net,
  seed: number,
): { server: CounterServer; sent: number; completed: number } {
  const rng = new Prng(seed);
  const server = new CounterServer(mode);
  type Ev = { at: number; kind: 'req' | 'reply'; req?: Req; reply?: Reply };
  const queue: Ev[] = [];
  const send = (now: number, ev: Omit<Ev, 'at'>) => {
    const copies = 1 + (rng.chance(net.dup) ? 1 : 0);
    for (let i = 0; i < copies; i++) {
      if (rng.chance(net.loss)) continue;
      queue.push({ ...ev, at: now + rng.int(1, net.maxDelay) });
    }
  };
  let now = 0;
  let seq = 1;
  let completed = 0;
  let sent = 0;
  let deadline = 0;
  const timeout = net.maxDelay * 2 + 1;
  const transmit = () => {
    sent++;
    send(now, { kind: 'req', req: { client: 1, seq, ack: seq - 1 } });
    deadline = now + timeout;
  };
  transmit();
  while (now < 1_000_000) {
    now++;
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0]!.at <= now) {
      const ev = queue.shift()!;
      if (ev.kind === 'req') send(now, { kind: 'reply', reply: server.handle(ev.req!) });
      else if (ev.reply!.seq === seq && completed < ops) {
        completed++;
        seq++;
        if (completed < ops) transmit();
      }
    }
    if (completed < ops && now >= deadline) transmit();
    if (completed >= ops && queue.length === 0) break;
  }
  return { server, sent, completed };
}

/* ------------------------------------------------------------------ *
 * 2. Retry amplification and retry budgets.
 * ------------------------------------------------------------------ */
export function leafCalls(
  layers: number,
  requests: number,
  attempts: number,
  budget: number | null,
): number {
  // Every call at the leaf fails, so every layer retries up to `attempts - 1` times.
  let incoming = requests;
  for (let l = 0; l < layers; l++) {
    let out = 0;
    let retries = 0;
    for (let i = 0; i < incoming; i++) {
      out++; // first attempt
      for (let a = 1; a < attempts; a++) {
        if (budget !== null && retries >= budget * incoming) break;
        retries++;
        out++;
      }
    }
    incoming = out;
  }
  return incoming;
}

/* ------------------------------------------------------------------ *
 * 3. Heartbeat failure detector in partial synchrony: adaptive timeout gives eventual accuracy.
 * ------------------------------------------------------------------ */
export interface FdRun {
  falseSuspicionsAfter: number;
  finalSuspectedWhenCrashed: boolean;
  timeout: number;
}

export function heartbeatRun(opts: {
  seed: number;
  adaptive: boolean;
  crashAt: number | null;
  gst: number;
  delta: number;
  horizon: number;
}): FdRun {
  const rng = new Prng(opts.seed);
  const period = 10;
  let timeout = 15;
  let lastArrival = 0;
  let suspected = false;
  const arrivals: number[] = [];
  for (let sendAt = period; sendAt <= opts.horizon; sendAt += period) {
    if (opts.crashAt !== null && sendAt >= opts.crashAt) break;
    const delay = sendAt < opts.gst ? rng.int(1, 400) : rng.int(1, opts.delta);
    arrivals.push(sendAt + delay);
  }
  arrivals.sort((a, b) => a - b);
  let ai = 0;
  let falseAfter = 0;
  for (let now = 1; now <= opts.horizon; now++) {
    while (ai < arrivals.length && arrivals[ai]! <= now) {
      lastArrival = arrivals[ai]!;
      ai++;
      if (suspected) {
        suspected = false;
        if (opts.adaptive) timeout += 10; // false suspicion: be more patient
      }
    }
    const nowSuspect = now - lastArrival > timeout;
    const crashed = opts.crashAt !== null && now >= opts.crashAt;
    if (nowSuspect && !suspected && !crashed && now > opts.gst + 500) falseAfter++;
    suspected = nowSuspect;
  }
  return { falseSuspicionsAfter: falseAfter, finalSuspectedWhenCrashed: suspected, timeout };
}

/* ------------------------------------------------------------------ *
 * 4. Phi accrual (exponential approximation as used by Cassandra) and SWIM indirect probing.
 * ------------------------------------------------------------------ */
const PHI_FACTOR = 1 / Math.LN10;
export const phiExponential = (sinceLast: number, meanInterval: number) =>
  (PHI_FACTOR * sinceLast) / meanInterval;

export function swimFalsePositives(
  n: number,
  k: number,
  periods: number,
  seed: number,
  badLinkLoss: number,
  goodLoss: number,
): { falseSuspects: number; maxMessagesPerNodePeriod: number } {
  const rng = new Prng(seed);
  // Node 0 probes node 1 over a degraded link; every other path is mostly healthy. Node 1 is ALIVE.
  const link = (a: number, b: number) =>
    (a === 0 && b === 1) || (a === 1 && b === 0) ? badLinkLoss : goodLoss;
  const ok = (a: number, b: number) => !rng.chance(link(a, b));
  let falseSuspects = 0;
  let maxMsgs = 0;
  for (let p = 0; p < periods; p++) {
    let msgs = 1; // ping
    let alive = ok(0, 1) && ok(1, 0);
    if (!alive) {
      const helpers = rng.shuffle([...Array(n).keys()].filter((x) => x > 1)).slice(0, k);
      for (const h of helpers) {
        msgs += 1; // ping-req
        if (ok(0, h) && ok(h, 1) && ok(1, h) && ok(h, 0)) alive = true;
        msgs += 3; // helper->target ping, target->helper ack, helper->origin ack (upper bound)
      }
    }
    if (!alive) falseSuspects++;
    maxMsgs = Math.max(maxMsgs, msgs);
  }
  return { falseSuspects, maxMessagesPerNodePeriod: maxMsgs };
}
