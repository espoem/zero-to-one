import http from 'node:http';

export interface HttpTimingBreakdown {
  dnsLookupMs: number;
  tcpConnectMs: number;
  ttfbMs: number;
  totalMs: number;
  statusCode: number;
}

export function measureHttpRequest(url: string): Promise<HttpTimingBreakdown> {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    let tDns = t0;
    let tConnect = t0;
    let tFirstByte = t0;

    const req = http.get(url, (res) => {
      res.once('data', () => {
        tFirstByte = performance.now();
      });

      res.on('data', () => {
        // Drain stream
      });

      res.on('end', () => {
        const tTotal = performance.now();
        resolve({
          dnsLookupMs: tDns - t0,
          tcpConnectMs: tConnect - tDns,
          ttfbMs: tFirstByte - tConnect,
          totalMs: tTotal - t0,
          statusCode: res.statusCode ?? 0,
        });
      });
    });

    req.on('socket', (socket) => {
      socket.on('lookup', () => {
        tDns = performance.now();
      });

      socket.on('connect', () => {
        tConnect = performance.now();
      });
    });

    req.on('error', reject);
  });
}
