// Stream building blocks used in module 05.
import { Readable, Transform, type TransformCallback } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { FrameBuffer, LineBuffer } from './05-framing.ts';

/**
 * Splits a byte or string stream into lines (objectMode output).
 * Invariant: after each transform() call, `this.tail` holds exactly the bytes after the last '\n'
 * seen so far, so no line is emitted before its terminator and none is lost at a chunk boundary.
 */
export class LineSplitter extends Transform {
  private readonly buffer = new LineBuffer();
  private readonly decoder = new StringDecoder('utf8');

  constructor() {
    super({ readableObjectMode: true });
  }

  override _transform(chunk: Buffer | string, _enc: BufferEncoding, cb: TransformCallback): void {
    const text = typeof chunk === 'string' ? chunk : this.decoder.write(chunk);
    for (const line of this.buffer.feed(text)) this.push(line);
    cb();
  }

  override _flush(cb: TransformCallback): void {
    const rest = this.buffer.tail + this.decoder.end();
    if (rest.length > 0) this.push(rest);
    this.buffer.tail = '';
    cb();
  }
}

/** A Readable that produces `count` chunks of `size` bytes, only when asked (pull-based). */
export function boundedProducer(count: number, size: number): Readable {
  let produced = 0;
  return new Readable({
    highWaterMark: 1024,
    read() {
      if (produced++ < count) this.push(Buffer.alloc(size, 0x61));
      else this.push(null);
    },
  });
}

/**
 * Decodes length-prefixed frames: [u32 big-endian length][payload] ...
 * Invariant: `this.pending` holds bytes that do not yet form a complete frame, so
 * pending.length < 4 or pending.length < 4 + declared length. Frames above `maxFrame` are rejected
 * before their payload is buffered (a memory-exhaustion defence).
 */
export class FrameDecoder extends Transform {
  private readonly buffer: FrameBuffer;
  constructor(maxFrame = 1 << 20) {
    super({ readableObjectMode: true });
    this.buffer = new FrameBuffer(maxFrame);
  }

  override _transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback): void {
    const step = this.buffer.feed(chunk);
    for (const frame of step.frames) this.push(Buffer.from(frame)); // copy: do not pin the upstream chunk
    if (step.error !== null) {
      return cb(
        Object.assign(
          new Error(`frame of ${step.declaredLength} bytes exceeds ${this.buffer.maxFrame}`),
          { code: step.error },
        ),
      );
    }
    cb();
  }

  override _flush(cb: TransformCallback): void {
    const error = this.buffer.finish();
    cb(
      error === null
        ? null
        : Object.assign(new Error('truncated frame at end of stream'), { code: error }),
    );
  }
}

export function encodeFrame(payload: Buffer): Buffer {
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32BE(payload.length, 0); // every byte of the unsafe allocation is overwritten
  return Buffer.concat([header, payload]);
}
