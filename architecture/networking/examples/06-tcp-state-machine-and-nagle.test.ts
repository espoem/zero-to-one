import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { TCPStateMachine } from './lib/06-tcp-fsm.ts';

describe('Module 06: TCP Finite State Machine & Sockets Mechanics', () => {
  it('correctly models the client and server 3-way handshake and 4-way teardown', () => {
    const client = new TCPStateMachine();
    const server = new TCPStateMachine();

    // 1. Passive Open (Server)
    server.passiveOpen();
    assert.equal(server.getState(), 'LISTEN');

    // 2. Active Open (Client sends SYN)
    client.activeOpen();
    assert.equal(client.getState(), 'SYN_SENT');

    // 3. Server receives SYN, sends SYN-ACK
    server.receiveSYN();
    assert.equal(server.getState(), 'SYN_RCVD');

    // 4. Client receives SYN-ACK, sends ACK -> ESTABLISHED
    client.receiveSYNACK();
    assert.equal(client.getState(), 'ESTABLISHED');

    // 5. Server receives ACK -> ESTABLISHED
    server.receiveACK();
    assert.equal(server.getState(), 'ESTABLISHED');

    // --- TEARDOWN ---
    // Client initiates Active Close (sends FIN)
    client.activeClose();
    assert.equal(client.getState(), 'FIN_WAIT_1');

    // Server receives FIN -> CLOSE_WAIT, sends ACK
    server.receiveFIN();
    assert.equal(server.getState(), 'CLOSE_WAIT');

    // Client receives ACK -> FIN_WAIT_2
    client.receiveACK();
    assert.equal(client.getState(), 'FIN_WAIT_2');

    // Server application finishes and calls close() -> sends FIN
    server.passiveCloseAppEnd();
    assert.equal(server.getState(), 'LAST_ACK');

    // Client receives FIN -> TIME_WAIT, sends ACK
    client.receiveFIN();
    assert.equal(client.getState(), 'TIME_WAIT');

    // Server receives ACK -> CLOSED
    server.receiveACK();
    assert.equal(server.getState(), 'CLOSED');

    // Client 2*MSL timer expires -> CLOSED
    client.timeWaitTimeout();
    assert.equal(client.getState(), 'CLOSED');
  });

  it('verifies real Node.js socket configuration: TCP_NODELAY and half-close', async () => {
    let serverReceived = '';
    const server = net.createServer({ allowHalfOpen: true }, (socket) => {
      socket.setNoDelay(true);
      socket.on('data', (chunk) => {
        serverReceived += chunk.toString();
      });
      socket.on('end', () => {
        // Echo back response before closing server side
        socket.write(`ECHO: ${serverReceived}`);
        socket.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as net.AddressInfo;

    const client = net.connect({ port: addr.port, host: '127.0.0.1', allowHalfOpen: true });
    client.setNoDelay(true);

    let clientReceived = '';
    const completed = new Promise<void>((resolve) => {
      client.on('data', (chunk) => {
        clientReceived += chunk.toString();
      });
      client.on('end', () => {
        resolve();
      });
    });

    // Write data, then half-close client transmit channel
    client.write('RequestData');
    client.end(); // Sends FIN

    await completed;
    assert.equal(clientReceived, 'ECHO: RequestData');

    client.destroy();
    server.close();
  });
});
