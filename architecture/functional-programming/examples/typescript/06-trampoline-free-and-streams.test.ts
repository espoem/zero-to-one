import test from 'node:test';
import assert from 'node:assert/strict';
import {
  type NaiveIO,
  naiveReturn,
  naiveFlatMap,
  type TailRec,
  Return,
  Suspend,
  flatMapTR,
  runTailRec,
  type FreeConsole,
  pureConsole,
  readLine,
  printLine,
  flatMapFree,
  interpretConsolePure,
  type Process,
  Halt,
  Emit,
  killProcess,
  bracketResource,
  takeProcess,
  runLog,
} from '../lib/06-trampoline-free-and-streams.ts';

// =============================================================================
// Tests
// =============================================================================

test('Module 12 negative test: naive recursive IO blows call stack at 25,000 flatMaps', () => {
  let io: NaiveIO<number> = naiveReturn(0);
  for (let i = 0; i < 25_000; i++) {
    const prev = io;
    io = naiveFlatMap(prev, (x) => naiveReturn(x + 1));
  }
  assert.throws(
    () => io(),
    (err: unknown) => err instanceof RangeError,
  );
});

test('Module 12: TailRec trampoline executes 100,000 chained flatMaps in O(1) stack', () => {
  let tr: TailRec<number> = Return(0);
  for (let i = 0; i < 100_000; i++) {
    tr = flatMapTR(tr, (x) => Suspend(() => Return(x + 1)));
  }
  assert.strictEqual(runTailRec(tr), 100_000);
});

test('Module 12: Free monad separates pure program description from pure test interpreter', () => {
  const greeter: FreeConsole<string> = flatMapFree(printLine('What is your name?'), () =>
    flatMapFree(readLine, (name) =>
      flatMapFree(printLine(`Hello, ${name}!`), () => pureConsole(name)),
    ),
  );

  const run1 = interpretConsolePure(greeter, ['Ada', 'unused']);
  assert.strictEqual(run1.result, 'Ada');
  assert.deepEqual(run1.outputs, ['What is your name?', 'Hello, Ada!']);
  assert.deepEqual(run1.remaining, ['unused']);
});

test('Module 12: pull-based Process guarantees resource finalizer runs on early take() and on downstream error', () => {
  let openHandles = 0;
  let closeCalls = 0;

  const linesFromFakeFile = (rows: readonly string[]): Process<string> =>
    bracketResource(
      () => {
        openHandles++;
        return { rows, idx: 0 };
      },
      (handle) => {
        const loop = (): Process<string> => {
          if (handle.idx >= handle.rows.length) return Halt();
          const row = handle.rows[handle.idx]!;
          handle.idx++;
          return Emit(row, loop);
        };
        return loop();
      },
      () => {
        openHandles--;
        closeCalls++;
      },
    );

  // Case 1: early termination via take(2) still closes resource
  const early = runLog(takeProcess(linesFromFakeFile(['a', 'b', 'c', 'd']), 2));
  assert.deepEqual(early, ['a', 'b']);
  assert.strictEqual(openHandles, 0);
  assert.strictEqual(closeCalls, 1);

  // Case 2: failure mid-stream triggers finalizer cleanup via killProcess
  const failAfterN = (p: Process<string>, limit: number): Process<string> => {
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
  };

  assert.throws(
    () => runLog(failAfterN(linesFromFakeFile(['x', 'y', 'z']), 1)),
    /downstream parse error/,
  );
  assert.strictEqual(openHandles, 0);
  assert.strictEqual(closeCalls, 2);
});
