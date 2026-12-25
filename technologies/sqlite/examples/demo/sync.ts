// Exchanges changes between a device and the server until both know everything.
import type { Device } from './device.ts';
import type { Reply } from './store.ts';

export async function sync(device: Device, server: string): Promise<void> {
  for (;;) {
    const changes = device.pending();
    const response = await fetch(new URL('/sync', server), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ changes, position: device.self.position }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
    const reply = (await response.json()) as Reply & { kind: 'entries' };
    device.apply(reply.entries);
    // The user can write during the request, so ask the database again.
    if (!reply.more && device.pending().length === 0) return;
  }
}
