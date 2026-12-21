export class SimulatedConnectedUDPSocket<T = Buffer> {
  private boundLocalPort: number;
  private connectedRemoteIp: string | null = null;
  private connectedRemotePort: number | null = null;
  private rxBuffer: T[] = [];

  constructor(localPort: number) {
    this.boundLocalPort = localPort;
  }

  connect(remoteIp: string, remotePort: number): void {
    this.connectedRemoteIp = remoteIp;
    this.connectedRemotePort = remotePort;
  }

  receivePacket(packet: T, srcIp: string, srcPort: number): boolean {
    // If connected, kernel automatically filters out packets not matching connected peer
    if (this.connectedRemoteIp && this.connectedRemotePort) {
      if (srcIp !== this.connectedRemoteIp || srcPort !== this.connectedRemotePort) {
        return false; // Silently discarded by kernel
      }
    }
    this.rxBuffer.push(packet);
    return true;
  }

  read(): T | undefined {
    return this.rxBuffer.shift();
  }

  getConnectedPeer(): { ip: string; port: number } | null {
    if (!this.connectedRemoteIp || !this.connectedRemotePort) return null;
    return { ip: this.connectedRemoteIp, port: this.connectedRemotePort };
  }
}
