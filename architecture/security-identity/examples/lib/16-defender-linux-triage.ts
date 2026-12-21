/**
 * Module 13: Defender Linux Triage Card helpers
 * Failed-login extraction, digest verification, key-mode check, listener triage.
 */
import { createHash } from 'node:crypto';

export interface FailedLogin {
  user: string;
  sourceIp: string;
}

export function extractFailedLogins(lines: readonly string[]): FailedLogin[] {
  const failures: FailedLogin[] = [];
  const pattern = /Failed password for (?:invalid user )?(\S+) from (\S+)/;
  for (const line of lines) {
    const match = pattern.exec(line);
    if (match) failures.push({ user: match[1]!, sourceIp: match[2]! });
  }
  return failures;
}

export function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function verifyDownload(content: Buffer | string, expectedDigest: string): boolean {
  return sha256(content) === expectedDigest;
}

export function isPrivateKeyModeSafe(mode: number): boolean {
  return (mode & 0o077) === 0;
}

export function exposedListeners(
  ssLines: readonly string[],
): Array<{ localAddress: string; port: string; pid: string }> {
  const exposed: Array<{ localAddress: string; port: string; pid: string }> = [];
  for (const line of ssLines) {
    if (!/LISTEN/.test(line)) continue;
    const match = /LISTEN\s+\d+\s+\d+\s+(\S+):(\d+)\s+.*?pid=(\d+)/.exec(line);
    if (!match) continue;
    const address = match[1]!;
    if (address === '0.0.0.0' || address === '[::]' || address === '*') {
      exposed.push({ localAddress: address, port: match[2]!, pid: match[3]! });
    }
  }
  return exposed;
}
