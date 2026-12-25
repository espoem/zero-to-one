/** One message on the wire: the length, a `#` and the text. */
export function frame(text: string): string {
  return `${text.length}#${text}`;
}

/**
 * A TCP connection delivers a stream, not messages. One chunk can hold half a message or three.
 * Keep `rest` and give it back together with the next chunk.
 */
export function readFrames(
  buffer: string,
  maxLength: number,
): { messages: string[]; rest: string } {
  const messages: string[] = [];
  let start = 0;
  for (;;) {
    const mark = buffer.indexOf('#', start);
    const digits = buffer.slice(start, mark === -1 ? undefined : mark);
    if (!/^\d{0,15}$/.test(digits) || (mark !== -1 && digits === '')) {
      throw new Error('A message must begin with its length.');
    }
    if (Number(digits) > maxLength) throw new Error('The message is too long.');
    const end = mark + 1 + Number(digits);
    if (mark === -1 || end > buffer.length) return { messages, rest: buffer.slice(start) };
    messages.push(buffer.slice(mark + 1, end));
    start = end;
  }
}
