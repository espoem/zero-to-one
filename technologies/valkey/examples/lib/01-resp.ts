/** An error that the server sent as a reply. The connection stays usable. */
export class ReplyError {
  readonly message: string;
  constructor(message: string) {
    this.message = message;
  }
}

/** A message that the server sends without a request, for example from Pub/Sub. */
export class Push {
  readonly items: Reply[];
  constructor(items: Reply[]) {
    this.items = items;
  }
}

export type Reply =
  | string
  | number
  | bigint
  | boolean
  | null
  | ReplyError
  | Push
  | Reply[]
  | Set<Reply>
  | Map<Reply, Reply>;

const CRLF = '\r\n';

/** Writes a command as an array of bulk strings. Lengths count bytes, not characters. */
export function encodeCommand(...words: string[]): Buffer {
  const parts = words.map((word) => `$${Buffer.byteLength(word)}${CRLF}${word}${CRLF}`);
  return Buffer.from(`*${words.length}${CRLF}${parts.join('')}`);
}

/** Reads one reply at `start`. Returns undefined if the bytes end before the reply does. */
export function parseReply(bytes: Buffer, start = 0): { value: Reply; next: number } | undefined {
  const lineEnd = bytes.indexOf(CRLF, start);
  if (lineEnd === -1) return undefined;
  const type = String.fromCharCode(bytes[start]!);
  const line = bytes.toString('utf8', start + 1, lineEnd);
  const body = lineEnd + 2;

  const items = (count: number): { values: Reply[]; next: number } | undefined => {
    const values: Reply[] = [];
    let next = body;
    // invariant: values holds every complete item between body and next
    while (values.length < count) {
      const item = parseReply(bytes, next);
      if (item === undefined) return undefined;
      values.push(item.value);
      next = item.next;
    }
    return { values, next };
  };
  const collect = (count: number, build: (values: Reply[]) => Reply) => {
    const found = items(count);
    return found && { value: build(found.values), next: found.next };
  };

  switch (type) {
    case '+':
      return { value: line, next: body };
    case '-':
      return { value: new ReplyError(line), next: body };
    case ':': {
      const integer = BigInt(line);
      const small = Number.isSafeInteger(Number(integer));
      return { value: small ? Number(integer) : integer, next: body };
    }
    case ',':
      return { value: parseDouble(line), next: body };
    case '#':
      return { value: line === 't', next: body };
    case '_':
      return { value: null, next: body };
    case '$': {
      const length = Number(line);
      if (length === -1) return { value: null, next: body };
      if (bytes.length < body + length + 2) return undefined;
      return { value: bytes.toString('utf8', body, body + length), next: body + length + 2 };
    }
    case '*':
      if (line === '-1') return { value: null, next: body };
      return collect(Number(line), (values) => values);
    case '~':
      return collect(Number(line), (values) => new Set(values));
    case '>':
      return collect(Number(line), (values) => new Push(values));
    case '%':
      return collect(Number(line) * 2, (values) => {
        const map = new Map<Reply, Reply>();
        for (let i = 0; i < values.length; i += 2) map.set(values[i]!, values[i + 1]!);
        return map;
      });
    default:
      throw new Error(`protocol error: unknown type ${JSON.stringify(type)}`);
  }
}

function parseDouble(text: string): number {
  if (text === 'inf') return Infinity;
  if (text === '-inf') return -Infinity;
  return Number(text);
}

/** Turns the pieces that a socket delivers into whole replies. */
export class ReplyReader {
  #rest: Buffer = Buffer.alloc(0);

  push(piece: Buffer): Reply[] {
    let bytes = Buffer.concat([this.#rest, piece]);
    const replies: Reply[] = [];
    for (let found = parseReply(bytes); found !== undefined; found = parseReply(bytes)) {
      replies.push(found.value);
      bytes = bytes.subarray(found.next);
      if (bytes.length === 0) break;
    }
    this.#rest = bytes;
    return replies;
  }
}
