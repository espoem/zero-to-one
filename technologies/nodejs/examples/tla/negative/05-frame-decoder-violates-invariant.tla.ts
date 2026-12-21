// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: maxFrame = 2; at most 4 feed/flush actions; chunks are fixed small byte sequences
// (valid 1-byte frame, split header/payload, zero-length frame, or an oversized declared length).
// Unmodeled: payload values, frames longer than 2 bytes, stream backpressure, and UTF-8 decoding.
// Implementation: technologies/nodejs/examples/lib/05-framing.ts (FrameBuffer).
import { FrameBuffer } from './mutants/05-frame-buffer-bug.ts';

let buffer = new FrameBuffer(2);
let steps = 0;
let emittedLengths: number[] = [];
let truncatedError = false;

const record = (frames: number[][]) => {
  for (const frame of frames) emittedLengths = [...emittedLengths, frame.length];
};

export const feedValidFrame = () => {
  if (steps >= 4) return;
  steps += 1;
  const step = buffer.feed([0, 0, 0, 1, 7]);
  record(step.frames);
};

export const feedSplitHeader = () => {
  if (steps >= 4) return;
  steps += 1;
  const step = buffer.feed([0, 0, 0, 1]);
  record(step.frames);
};

export const feedPayload = () => {
  if (steps >= 4) return;
  steps += 1;
  const step = buffer.feed([7]);
  record(step.frames);
};

export const feedZeroLength = () => {
  if (steps >= 4) return;
  steps += 1;
  const step = buffer.feed([0, 0, 0, 0]);
  record(step.frames);
};

export const feedOversized = () => {
  if (steps >= 4) return;
  steps += 1;
  const step = buffer.feed([0, 0, 0, 3]);
  record(step.frames);
};

export const flush = () => {
  if (steps >= 4) return;
  steps += 1;
  if (buffer.finish() === 'E_TRUNCATED') truncatedError = true;
};

// Invariant: [Module 05 §7](../../../modules/05-buffers-streams-backpressure.md#7-binary-protocols-framing-over-a-byte-stream) — no frame longer than maxFrame is ever emitted, and an oversized declared length is rejected before its payload is buffered.
export const neverEmitsOversizedFrame = (): boolean =>
  emittedLengths.every((length) => length <= 2) && !(truncatedError && emittedLengths.length > 4);
