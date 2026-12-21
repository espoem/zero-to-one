// Seeded bug: LineBuffer drops the unterminated tail instead of carrying it to the next chunk.
// Pure buffers behind the stream transforms in module 05: line splitting and length-prefixed framing.
// No Node built-ins, so bounded model checks can import this file directly.

/** Splits text chunks on '\n'. Invariant: tail is always the text after the last '\n' consumed. */
export class LineBuffer {
  tail = '';
  feed(text: string): string[] {
    const parts = (this.tail + text).split('\n');
    parts.pop();
    this.tail = '';
    return parts;
  }
  finish(): string | null {
    const rest = this.tail;
    this.tail = '';
    return rest.length > 0 ? rest : null;
  }
}

export interface FrameStep {
  frames: number[][];
  error: 'E_FRAME_TOO_LARGE' | null;
  declaredLength: number;
}

/**
 * Decodes length-prefixed frames: [u32 big-endian length][payload] ...
 * Invariant: pending holds only an incomplete header or an incomplete payload, and a declared
 * length above maxFrame is rejected before its payload is buffered.
 */
export class FrameBuffer {
  pending: number[] = [];
  readonly maxFrame: number;
  constructor(maxFrame = 1 << 20) {
    this.maxFrame = maxFrame;
  }
  feed(bytes: Uint8Array | readonly number[]): FrameStep {
    for (const byte of bytes) this.pending.push(byte);
    const frames: number[][] = [];
    while (this.pending.length >= 4) {
      const len =
        ((this.pending[0]! << 24) |
          (this.pending[1]! << 16) |
          (this.pending[2]! << 8) |
          this.pending[3]!) >>>
        0;
      if (len > this.maxFrame) {
        return { frames, error: 'E_FRAME_TOO_LARGE', declaredLength: len };
      }
      if (this.pending.length < 4 + len) break;
      frames.push(this.pending.slice(4, 4 + len));
      this.pending = this.pending.slice(4 + len);
    }
    return { frames, error: null, declaredLength: 0 };
  }
  finish(): 'E_TRUNCATED' | null {
    return this.pending.length === 0 ? null : 'E_TRUNCATED';
  }
}

export function encodeFrameBytes(payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + payload.length);
  const len = payload.length;
  out[0] = (len >>> 24) & 0xff;
  out[1] = (len >>> 16) & 0xff;
  out[2] = (len >>> 8) & 0xff;
  out[3] = len & 0xff;
  out.set(payload, 4);
  return out;
}
