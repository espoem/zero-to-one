import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

interface FailedLogin {
  user: string;
  sourceIp: string;
}

function extractFailedLogins(lines: readonly string[]): FailedLogin[] {
  const failures: FailedLogin[] = [];
  const pattern = /Failed password for (?:invalid user )?(\S+) from (\S+)/;
  for (const line of lines) {
    const match = pattern.exec(line);
    if (match) failures.push({ user: match[1]!, sourceIp: match[2]! });
  }
  return failures;
}

function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex');
}

function verifyDownload(content: Buffer | string, expectedDigest: string): boolean {
  return sha256(content) === expectedDigest;
}

function isPrivateKeyModeSafe(mode: number): boolean {
  return (mode & 0o077) === 0;
}

function exposedListeners(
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

describe('Defender Linux triage helpers', () => {
  it('extracts only failed-password lines and groups by user/source IP', () => {
    const lines = [
      'Jan  2 10:00:01 host sshd[1]: Failed password for root from 203.0.113.9 port 22 ssh2',
      'Jan  2 10:00:02 host sshd[1]: Failed password for invalid user admin from 203.0.113.9 port 22 ssh2',
      'Jan  2 10:00:03 host sshd[1]: Accepted publickey for alice from 198.51.100.4 port 22 ssh2',
      'Jan  2 10:00:04 host sshd[1]: Failed password for alice from 198.51.100.8 port 22 ssh2',
    ];
    const failures = extractFailedLogins(lines);
    assert.deepEqual(failures, [
      { user: 'root', sourceIp: '203.0.113.9' },
      { user: 'admin', sourceIp: '203.0.113.9' },
      { user: 'alice', sourceIp: '198.51.100.8' },
    ]);
  });

  it('verifies a downloaded artifact digest and rejects a tampered byte', () => {
    const content = Buffer.from('v1.2.3 release artifact');
    const expected = sha256(content);
    assert.equal(verifyDownload(content, expected), true);
    const tampered = Buffer.from(content);
    tampered[0] = tampered[0]! ^ 0x01;
    assert.equal(verifyDownload(tampered, expected), false);
  });

  it('flags permissive private-key modes and accepts 600/400', () => {
    assert.equal(isPrivateKeyModeSafe(0o600), true);
    assert.equal(isPrivateKeyModeSafe(0o400), true);
    assert.equal(isPrivateKeyModeSafe(0o644), false);
    assert.equal(isPrivateKeyModeSafe(0o640), false);

    const dir = mkdtempSync(join(tmpdir(), 'triage-'));
    const keyPath = join(dir, 'key.pem');
    writeFileSync(keyPath, 'private');
    chmodSync(keyPath, 0o600);
    const safeMode = statSync(keyPath).mode & 0o777;
    assert.equal(isPrivateKeyModeSafe(safeMode), true);
  });

  it('reports only externally bound LISTEN sockets from ss output', () => {
    const ssLines = [
      'tcp   LISTEN 0      4096   0.0.0.0:22          0.0.0.0:*    users:(("sshd",pid=101,fd=3))',
      'tcp   LISTEN 0      4096   127.0.0.1:5432      0.0.0.0:*    users:(("postgres",pid=202,fd=5))',
      'tcp   LISTEN 0      4096   [::]:443             [::]:*       users:(("nginx",pid=303,fd=6))',
    ];
    assert.deepEqual(exposedListeners(ssLines), [
      { localAddress: '0.0.0.0', port: '22', pid: '101' },
      { localAddress: '[::]', port: '443', pid: '303' },
    ]);
  });
});
