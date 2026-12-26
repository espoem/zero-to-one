// Security utilities for module 13.
import net, { BlockList } from 'node:net';
import dns from 'node:dns';
import { timingSafeEqual, createHash } from 'node:crypto';

/** Deep merge that refuses prototype-polluting keys and only follows plain objects. */
export function safeMerge<T extends Record<string, unknown>>(target: T, source: unknown): T {
  if (source === null || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const value = (source as Record<string, unknown>)[key];
    const current = (target as Record<string, unknown>)[key];
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      current &&
      typeof current === 'object'
    ) {
      safeMerge(current as Record<string, unknown>, value);
    } else {
      Object.defineProperty(target, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return target;
}

/** The classic vulnerable merge, kept for the negative test. */
export function naiveMerge(
  target: Record<string, any>,
  source: Record<string, any>,
): Record<string, any> {
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object') {
      target[key] ??= {};
      naiveMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

/** Addresses an outbound fetch to a user-supplied URL must never reach. */
export function privateAddressBlockList(): BlockList {
  const b = new BlockList();
  b.addSubnet('127.0.0.0', 8, 'ipv4'); // loopback
  b.addSubnet('10.0.0.0', 8, 'ipv4');
  b.addSubnet('172.16.0.0', 12, 'ipv4');
  b.addSubnet('192.168.0.0', 16, 'ipv4');
  b.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local, including cloud metadata 169.254.169.254
  b.addSubnet('100.64.0.0', 10, 'ipv4'); // carrier-grade NAT
  b.addSubnet('0.0.0.0', 8, 'ipv4');
  b.addSubnet('192.0.0.0', 24, 'ipv4'); // IETF protocol assignments
  b.addSubnet('192.88.99.0', 24, 'ipv4'); // deprecated 6to4 relay
  b.addSubnet('198.18.0.0', 15, 'ipv4'); // benchmarking
  b.addSubnet('224.0.0.0', 4, 'ipv4'); // multicast
  b.addSubnet('240.0.0.0', 4, 'ipv4'); // reserved, with the broadcast address
  // Public IPv6 hosts are inside 2000::/3. A rule for ::/3 is not possible: BlockList also compares
  // IPv4 addresses with IPv6 rules, as ::ffff:a.b.c.d, and would refuse every IPv4 address.
  b.addSubnet('::', 96, 'ipv6'); // :: reaches the local host on Linux; ::1 is loopback
  b.addSubnet('::ffff:0:0:0', 96, 'ipv6'); // translated IPv4 addresses
  b.addSubnet('64:ff9b::', 32, 'ipv6'); // NAT64: contains an IPv4 address
  b.addSubnet('100::', 8, 'ipv6'); // discard
  b.addSubnet('200::', 7, 'ipv6'); // up to 1fff:: not assigned to public hosts
  b.addSubnet('400::', 6, 'ipv6');
  b.addSubnet('800::', 5, 'ipv6');
  b.addSubnet('1000::', 4, 'ipv6');
  b.addSubnet('4000::', 2, 'ipv6');
  b.addSubnet('8000::', 1, 'ipv6'); // unique local, link-local, multicast
  b.addSubnet('2001::', 23, 'ipv6'); // protocol assignments, with Teredo
  b.addSubnet('2001:db8::', 32, 'ipv6'); // documentation
  b.addSubnet('2002::', 16, 'ipv6'); // 6to4: contains an IPv4 address
  b.addSubnet('3fff::', 20, 'ipv6'); // documentation
  return b;
}

function normalise(address: string, family: number): { address: string; type: 'ipv4' | 'ipv6' } {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address); // IPv4-mapped IPv6 hides an IPv4 target
  if (mapped) return { address: mapped[1]!, type: 'ipv4' };
  return { address, type: family === 6 ? 'ipv6' : 'ipv4' };
}

/**
 * A `lookup` function for net/http/undici that resolves, then REJECTS private targets.
 * Because the check happens inside the connection's own lookup, the address checked is the
 * address connected to: no time-of-check/time-of-use gap for DNS rebinding.
 */
export function ssrfSafeLookup(
  blockList = privateAddressBlockList(),
  resolve: typeof dns.lookup = dns.lookup,
): net.LookupFunction {
  return ((
    hostname: string,
    options: dns.LookupOptions,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | dns.LookupAddress[],
      family?: number,
    ) => void,
  ) => {
    resolve(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, '', 0);
      const list = addresses as dns.LookupAddress[];
      for (const a of list) {
        const n = normalise(a.address, a.family);
        if (blockList.check(n.address, n.type)) {
          return callback(
            Object.assign(new Error(`blocked address ${a.address} for ${hostname}`), {
              code: 'E_SSRF_BLOCKED',
            }),
            '',
            0,
          );
        }
      }
      if (options.all) return callback(null, list);
      const first = list[0]!;
      callback(null, first.address, first.family);
    });
  }) as net.LookupFunction;
}

/** Constant-time comparison of secrets of any length (hash first so lengths match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}
