// Seeded bug: receivePacket checks only the source IP and ignores the connected source port.
// Bounds: one UDP socket, peer addresses {'192.168.1.100', '10.0.0.99'} x ports {5000, 6000}, at most 4 actions.
// Unmodeled: real kernel routing, ICMP errors, socket buffer overflow, checksum corruption, and packet reordering.
// Implementation: architecture/networking/examples/lib/05-udp-socket.ts (SimulatedConnectedUDPSocket).
import { SimulatedConnectedUDPSocket } from './mutants/05-udp-socket-ignores-port.ts';

type Ip = '192.168.1.100' | '10.0.0.99';
type Port = 5000 | 6000;

const sock = new SimulatedConnectedUDPSocket<string>(8080);
let connected = false;
let peerIp: Ip | null = null;
let peerPort: Port | null = null;
let lastAccepted: boolean | null = null;
let lastExpected: boolean | null = null;
let steps = 0;

export const connect = (ip: Ip, port: Port) => {
  if (steps >= 4) return;
  sock.connect(ip, port);
  connected = true;
  peerIp = ip;
  peerPort = port;
  steps += 1;
};

export const receive = (srcIp: Ip, srcPort: Port) => {
  if (steps >= 4) return;
  lastAccepted = sock.receivePacket(`${srcIp}:${srcPort}`, srcIp, srcPort);
  lastExpected = !connected || (srcIp === peerIp && srcPort === peerPort);
  steps += 1;
};

// Invariant: [Module 05 §2](../../../modules/05-udp-and-sockets.md#unconnected-vs-connected-udp-sockets)
// A connected UDP socket accepts a datagram if and only if its source IP and source port match the connected peer tuple.
export const connectedUdpAcceptsOnlyConnectedPeer = (): boolean => {
  if (lastAccepted === null) return true;
  return lastAccepted === lastExpected;
};
