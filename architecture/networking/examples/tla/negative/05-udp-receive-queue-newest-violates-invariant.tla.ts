// Seeded-bug spec: a read takes the newest datagram (exit 12).
// Bounds: one socket, two senders, at most 3 datagrams, one connect at any time, reads at any time.
// Unmodeled: a full receive buffer, datagrams that the network loses or reorders, and ICMP errors.
// Implementation: architecture/networking/examples/lib/05-udp-socket.ts (SimulatedConnectedUDPSocket).
import { SimulatedConnectedUDPSocket } from './mutants/05-udp-reads-newest.ts';

let sock = new SimulatedConnectedUDPSocket<number>(8080);
let sent = 0;
let connected = false;
let waiting: number[] = [];
let wrongRead = false;

export const connect = () => {
  sock.connect('10.0.0.1', 5000);
  connected = true;
};

export const receive = (sender: 1 | 2) => {
  if (sent >= 3) return;
  sent += 1;
  sock.receivePacket(sent, `10.0.0.${sender}`, 5000);
  if (!connected || sender === 1) waiting = [...waiting, sent];
};

export const read = () => {
  const [expected, ...rest] = waiting;
  if (sock.read() !== expected) wrongRead = true;
  waiting = rest;
};

// Invariant: [Module 05 §2](../../../modules/05-udp-and-sockets.md#unconnected-vs-connected-udp-sockets)
// A read returns the accepted datagrams once and in the order of arrival. A datagram that another peer sent before connect() stays in the queue.
export const readsFollowTheArrivalOrder = (): boolean => !wrongRead;
