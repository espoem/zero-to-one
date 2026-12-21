// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: at most 3 feed chunks from {a, b, a\n, b\n, \n}; at most one finish() call.
// Unmodeled: multi-byte UTF-8 character splitting (handled by StringDecoder), large inputs,
// stream backpressure, and final flush ordering.
// Implementation: technologies/nodejs/examples/lib/05-framing.ts (LineBuffer).
import { LineBuffer } from './mutants/05-line-buffer-bug.ts';

let buffer = new LineBuffer();
let input = '';
let emitted: string[] = [];
let fixed = false;
let feeds = 0;
let finished = false;

export const feedA = () => {
  if (feeds >= 3 || finished) return;
  feeds += 1;
  input += 'a';
  emitted = [...emitted, ...buffer.feed('a')];
};

export const feedB = () => {
  if (feeds >= 3 || finished) return;
  feeds += 1;
  input += 'b';
  emitted = [...emitted, ...buffer.feed('b')];
};

export const feedALine = () => {
  if (feeds >= 3 || finished) return;
  feeds += 1;
  input += 'a\n';
  emitted = [...emitted, ...buffer.feed('a\n')];
};

export const feedBLine = () => {
  if (feeds >= 3 || finished) return;
  feeds += 1;
  input += 'b\n';
  emitted = [...emitted, ...buffer.feed('b\n')];
};

export const feedEmptyLine = () => {
  if (feeds >= 3 || finished) return;
  feeds += 1;
  input += '\n';
  emitted = [...emitted, ...buffer.feed('\n')];
};

export const finish = () => {
  if (finished) return;
  finished = true;
  const tail = buffer.finish();
  if (tail !== null) {
    emitted = [...emitted, tail];
    fixed = true;
  }
};

// Invariant: [Module 05 §6](../../../modules/05-buffers-streams-backpressure.md#6-implementing-a-transform-correctly) — emitted lines plus the unterminated tail reproduce the exact input text, so output depends only on the concatenated chunks.
export const linesReproduceInput = (): boolean => {
  if (!finished) {
    return emitted.map((line) => line + '\n').join('') + buffer.tail === input;
  }
  if (fixed) {
    const last = emitted[emitted.length - 1];
    const body = emitted
      .slice(0, -1)
      .map((line) => line + '\n')
      .join('');
    return body + (last ?? '') === input;
  }
  return emitted.map((line) => line + '\n').join('') === input;
};
