export interface BGPRoute {
  prefix: string;
  nextHop: string;
  weight?: number; // Local to router (default 0)
  localPref?: number; // AS-wide (default 100)
  locallyOriginated?: boolean;
  asPath: number[]; // List of ASNs
  origin: 'IGP' | 'EGP' | 'INCOMPLETE'; // IGP(0) < EGP(1) < INCOMPLETE(2)
  med?: number; // Multi-Exit Discriminator (lower preferred)
  isEBGP: boolean; // eBGP preferred over iBGP
  igpMetric?: number; // Metric to NEXT_HOP (lower preferred)
  routerId: string; // Tie-breaker (lower numeric IP)
}

export function compareBGPPaths(a: BGPRoute, b: BGPRoute): number {
  // 1. Highest Weight
  const weightA = a.weight ?? 0;
  const weightB = b.weight ?? 0;
  if (weightA !== weightB) return weightB - weightA;

  // 2. Highest LOCAL_PREF
  const lpA = a.localPref ?? 100;
  const lpB = b.localPref ?? 100;
  if (lpA !== lpB) return lpB - lpA;

  // 3. Locally Originated
  const localA = a.locallyOriginated ? 1 : 0;
  const localB = b.locallyOriginated ? 1 : 0;
  if (localA !== localB) return localB - localA;

  // 4. Shortest AS_PATH
  if (a.asPath.length !== b.asPath.length) {
    return a.asPath.length - b.asPath.length;
  }

  // 5. Origin Code (IGP < EGP < INCOMPLETE)
  const originRank = { IGP: 0, EGP: 1, INCOMPLETE: 2 };
  if (originRank[a.origin] !== originRank[b.origin]) {
    return originRank[a.origin] - originRank[b.origin];
  }

  // 6. Lowest MED
  const medA = a.med ?? 0;
  const medB = b.med ?? 0;
  if (medA !== medB) return medA - medB;

  // 7. eBGP over iBGP
  if (a.isEBGP !== b.isEBGP) {
    return a.isEBGP ? -1 : 1;
  }

  // 8. Lowest IGP metric to NEXT_HOP
  const igpA = a.igpMetric ?? 0;
  const igpB = b.igpMetric ?? 0;
  if (igpA !== igpB) return igpA - igpB;

  // 9. Lowest BGP Router ID (alphabetical comparison of IPv4 string)
  return a.routerId.localeCompare(b.routerId);
}

export function selectBestBGPRoute(routes: BGPRoute[]): BGPRoute {
  if (routes.length === 0) throw new Error('No routes provided');
  const sorted = [...routes].sort(compareBGPPaths);
  return sorted[0]!;
}

export interface ROA {
  prefix: string;
  prefixLength: number;
  maxLength: number;
  asn: number;
}

export type RovStatus = 'VALID' | 'INVALID' | 'NOT_FOUND';

export function validateRPKI(
  advertisedPrefix: string,
  advertisedAsn: number,
  roaDatabase: ROA[],
): RovStatus {
  const [ip, lenStr] = advertisedPrefix.split('/');
  const len = Number.parseInt(lenStr ?? '32', 10);

  // Check if any ROA covers this prefix
  const coveringRoas = roaDatabase.filter((r) => {
    const [roaIp, roaLenStr] = r.prefix.split('/');
    const roaLen = Number.parseInt(roaLenStr ?? '32', 10);
    // Simple equality or covering check for demo
    return roaIp === ip && len >= roaLen;
  });

  if (coveringRoas.length === 0) {
    return 'NOT_FOUND';
  }

  // If covering ROA exists, check if any matches ASN and length
  const matched = coveringRoas.some((r) => r.asn === advertisedAsn && len <= r.maxLength);
  return matched ? 'VALID' : 'INVALID';
}
