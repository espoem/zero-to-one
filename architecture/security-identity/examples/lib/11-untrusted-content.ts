/**
 * Module 11: untrusted text, files and fields.
 * One function for each place where untrusted input changes its meaning.
 */
import { randomUUID } from 'node:crypto';

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** For text between tags and for QUOTED attribute values. Not for URLs, scripts or unquoted attributes. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]!);
}

/** Returns the parsed URL of a link, or null. The parser decides on the scheme, as the browser does. */
export function safeLinkUrl(input: string, base: string): string | null {
  const url = URL.parse(input, base);
  return url && ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null;
}

/** For data inside <script type="application/json">. JSON alone does not stop "</script>". */
export function jsonForScriptElement(value: unknown): string {
  return JSON.stringify(value).replace(/</g, String.raw`\u003c`);
}

/** Copies only the named fields, so that a client cannot set the others. */
export function pickFields<T extends object, K extends keyof T>(
  body: T,
  allowed: readonly K[],
): Partial<Pick<T, K>> {
  const picked: Partial<Pick<T, K>> = {};
  for (const key of allowed) {
    if (Object.hasOwn(body, key)) picked[key] = body[key];
  }
  return picked;
}

const IMAGE_SIGNATURES = [
  { type: 'image/png', extension: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
];

/**
 * Accepts an upload by size and signature. The name is new, and the type comes from the server.
 * A signature proves only the first bytes, so the response headers must stop content sniffing.
 */
export function acceptImage(
  content: Uint8Array,
  maxBytes: number,
): { storedName: string; headers: Record<string, string> } {
  if (content.length > maxBytes) throw new Error('file too large');
  const format = IMAGE_SIGNATURES.find(({ bytes }) => bytes.every((b, i) => content[i] === b));
  if (!format) throw new Error('file type not allowed');
  return {
    storedName: `${randomUUID()}.${format.extension}`,
    headers: { 'Content-Type': format.type, 'X-Content-Type-Options': 'nosniff' },
  };
}

/** A small firewall rule for teaching: it decodes once and searches the inspected part of the body. */
export function firewallMatches(body: string, inspectedChars: number): boolean {
  return /<script/i.test(decodeURIComponent(body.slice(0, inspectedChars)));
}
