// The payment provider, a system of another company. The test decides how it behaves.
// Started as a program, it accepts every payment.
import { createServer } from 'node:http';
import { once } from 'node:events';

export type Behaviour = 'pay' | 'decline' | 'lose the answer' | 'be down';

export class Provider {
  behaviour: Behaviour = 'pay';
  /** All money that was really taken, by the key of the request. */
  readonly charged = new Map<string, number>();
  readonly declined = new Set<string>();
  readonly requests = new Map<string, number>();

  private readonly server = createServer(async (request, response) => {
    const key = String(request.headers['idempotency-key']);
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const { totalCents } = JSON.parse(Buffer.concat(chunks).toString()) as { totalCents: number };
    if (this.behaviour === 'be down') return void response.writeHead(503).end();
    // The first answer for a key is the answer for ever.
    if (!this.charged.has(key) && !this.declined.has(key)) {
      if (this.behaviour === 'decline') this.declined.add(key);
      else this.charged.set(key, totalCents);
    }
    if (this.behaviour === 'lose the answer') return void request.socket.destroy();
    const state = this.charged.has(key) ? 'paid' : 'declined';
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ state }));
  });

  async start(port: number): Promise<void> {
    this.server.listen(port, '127.0.0.1');
    await once(this.server, 'listening');
  }
  stop(): void {
    this.server.close();
    this.server.closeAllConnections();
  }
}

if (import.meta.main) await new Provider().start(4472);
