// Seeded bug: bracketResource omits released guard in releaseOnce, violating atMostOneRelease (expected exit 12).
// Bounds: stream length in {0, 1, 2}; takeN in {0, 1, 2}; failAt in {-1, 0, 1} (-1 disables error);
// single bracketResource lifecycle executed with runLog (plus re-entrant double kill when rows >= 1,
// takeN === 1, failAt === -1); tracks acquireCalls, openHandles, closeCalls.
// Unmodeled: asynchronous fiber cancellation, nested multi-resource brackets, chunked FS2 batches.
// Implementation: architecture/functional-programming/examples/lib/06-trampoline-free-and-streams.ts (bracketResource, takeProcess, killProcess, runLog).
import {
  type Process,
  Halt,
  Emit,
  bracketResource,
  killProcess,
  runLog,
  takeProcess,
} from './mutants/12-process-bracket-double-release.ts';

let ran = false;
let acquireCalls = 0;
let openHandles = 0;
let closeCalls = 0;
let emittedCount = 0;
let maxExpected = 0;

function failAfterN<O>(p: Process<O>, limit: number): Process<O> {
  if (p.tag === 'Halt') return p;
  if (p.tag === 'Emit') {
    if (limit === 0) {
      killProcess(p.tail(true));
      return Halt(new Error('downstream parse error'));
    }
    return Emit(p.head, (killed) =>
      killed ? killProcess(p.tail(true)) : failAfterN(p.tail(false), limit - 1),
    );
  }
  return {
    tag: 'Await',
    acquireOrStep: (killed) =>
      killed ? killProcess(p.acquireOrStep(true)) : failAfterN(p.acquireOrStep(false), limit),
  };
}

export const runStream = (rows: 0 | 1 | 2, takeN: 0 | 1 | 2, failAt: -1 | 0 | 1): void => {
  if (ran) return;
  maxExpected = Math.min(rows, takeN);
  const src: Process<number> = bracketResource(
    () => {
      acquireCalls += 1;
      openHandles += 1;
      return { idx: 0 };
    },
    (handle) => {
      const loop = (): Process<number> => {
        if (handle.idx >= rows) return Halt();
        const v = handle.idx;
        handle.idx += 1;
        return Emit(v, loop);
      };
      return loop();
    },
    () => {
      openHandles -= 1;
      closeCalls += 1;
    },
  );

  if (failAt === -1 && rows >= 1 && takeN === 1) {
    // Re-entrant duplicate kill on an Emit continuation must still release at most once.
    const step = src.tag === 'Await' ? src.acquireOrStep(false) : src;
    if (step.tag === 'Emit') {
      step.tail(true);
      step.tail(true);
    }
    emittedCount = 0;
  } else {
    const taken = takeProcess(src, takeN);
    const pipeline = failAt >= 0 ? failAfterN(taken, failAt) : taken;

    try {
      const out = runLog(pipeline);
      emittedCount = out.length;
    } catch {
      emittedCount = 0;
    }
  }
  ran = true;
};

// Invariant: [Module 12 §5](../../../modules/12-effects-io-trampolining-st-and-streaming.md#5-stream-processing-and-incremental-io-process)
// Every acquired resource handle is released on normal EOF, early take(n) halt, and downstream error.
export const releasedMatchesAcquired = (): boolean =>
  openHandles === 0 && closeCalls === acquireCalls && emittedCount <= maxExpected;

// Invariant: [Module 12 §5](../../../modules/12-effects-io-trampolining-st-and-streaming.md#5-stream-processing-and-incremental-io-process)
// Each resource lifecycle invokes release at most once and never drives openHandles negative.
export const atMostOneRelease = (): boolean => closeCalls <= 1 && openHandles >= 0;
