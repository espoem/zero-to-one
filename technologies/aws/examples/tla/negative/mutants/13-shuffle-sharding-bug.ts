// Faithful copy of ShuffleShardingRouter from technologies/aws/examples/lib/13-shuffle-sharding.ts
// with one seeded bug: selected node indices are not sorted before mapping to node names.
const SHA256_K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(value: number, shift: number): number {
  return ((value >>> shift) | (value << (32 - shift))) >>> 0;
}

// Pure-JS SHA-256 so the shuffle-sharding model carries no node:crypto import for TLA-ts.
export function sha256Buffer(text: string): Uint8Array {
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  const low = bitLength >>> 0;
  for (let i = 0; i < 4; i++) bytes.push((high >>> (24 - i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push((low >>> (24 - i * 8)) & 0xff);

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const w: number[] = [];
    for (let i = 0; i < 16; i++) {
      const offset = chunk + i * 4;
      w.push(
        (((bytes[offset] ?? 0) << 24) |
          ((bytes[offset + 1] ?? 0) << 16) |
          ((bytes[offset + 2] ?? 0) << 8) |
          (bytes[offset + 3] ?? 0)) >>>
          0,
      );
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        (rotr32(w[i - 15] ?? 0, 7) ^ rotr32(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3)) >>> 0;
      const s1 =
        (rotr32(w[i - 2] ?? 0, 17) ^ rotr32(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10)) >>> 0;
      w.push((((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0) >>> 0);
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const s1 = (rotr32(e ?? 0, 6) ^ rotr32(e ?? 0, 11) ^ rotr32(e ?? 0, 25)) >>> 0;
      const ch = (((e ?? 0) & (f ?? 0)) ^ (~(e ?? 0) & (g ?? 0))) >>> 0;
      const temp1 = ((((h ?? 0) + s1) >>> 0) + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const s0 = (rotr32(a ?? 0, 2) ^ rotr32(a ?? 0, 13) ^ rotr32(a ?? 0, 22)) >>> 0;
      const maj = (((a ?? 0) & (b ?? 0)) ^ ((a ?? 0) & (c ?? 0)) ^ ((b ?? 0) & (c ?? 0))) >>> 0;
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = ((d ?? 0) + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = ((hash[0] ?? 0) + (a ?? 0)) >>> 0;
    hash[1] = ((hash[1] ?? 0) + (b ?? 0)) >>> 0;
    hash[2] = ((hash[2] ?? 0) + (c ?? 0)) >>> 0;
    hash[3] = ((hash[3] ?? 0) + (d ?? 0)) >>> 0;
    hash[4] = ((hash[4] ?? 0) + (e ?? 0)) >>> 0;
    hash[5] = ((hash[5] ?? 0) + (f ?? 0)) >>> 0;
    hash[6] = ((hash[6] ?? 0) + (g ?? 0)) >>> 0;
    hash[7] = ((hash[7] ?? 0) + (h ?? 0)) >>> 0;
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const word = hash[i] ?? 0;
    out[i * 4] = (word >>> 24) & 0xff;
    out[i * 4 + 1] = (word >>> 16) & 0xff;
    out[i * 4 + 2] = (word >>> 8) & 0xff;
    out[i * 4 + 3] = word & 0xff;
  }
  return out;
}

export class ShuffleShardingRouter {
  public totalNodes: number;
  public nodesPerShard: number;
  public nodePrefix: string;

  constructor(totalNodes: number, nodesPerShard: number, nodePrefix = 'worker-node-') {
    if (totalNodes < nodesPerShard) {
      throw new Error('totalNodes must be greater than or equal to nodesPerShard');
    }
    if (nodesPerShard < 1) {
      throw new Error('nodesPerShard must be at least 1');
    }
    this.totalNodes = totalNodes;
    this.nodesPerShard = nodesPerShard;
    this.nodePrefix = nodePrefix;
  }

  calculateCombinations(): number {
    let numerator = 1;
    let denominator = 1;
    for (let i = 0; i < this.nodesPerShard; i++) {
      numerator *= this.totalNodes - i;
      denominator *= i + 1;
    }
    return Math.round(numerator / denominator);
  }

  assignTenant(tenantId: string): string[] {
    const hash = sha256Buffer(tenantId);
    const candidateIndices: number[] = [];
    for (let i = 0; i < this.totalNodes; i++) {
      candidateIndices.push(i);
    }

    const selected: number[] = [];
    let offset = 0;

    for (let step = 0; step < this.nodesPerShard; step++) {
      const position = offset % 30;
      const randValue = ((hash[position] ?? 0) << 8) | (hash[position + 1] ?? 0);
      offset += 2;
      const indexInCandidates = randValue % candidateIndices.length;
      const chosen = candidateIndices[indexInCandidates];
      if (chosen !== undefined) {
        selected.push(chosen);
      }
      candidateIndices.splice(indexInCandidates, 1);
    }

    // Seeded bug: sort removed, so shard node order is unsorted.
    return selected.map((idx) => `${this.nodePrefix}${idx.toString().padStart(2, '0')}`);
  }

  computeOverlap(tenantA: string, tenantB: string): number {
    const shardA = new Set(this.assignTenant(tenantA));
    const shardB = this.assignTenant(tenantB);
    let common = 0;
    for (const node of shardB) {
      if (shardA.has(node)) common++;
    }
    return common;
  }

  simulatePoisonPill(
    poisonTenantId: string,
    candidateTenants: string[],
  ): {
    crashedNodes: string[];
    fullyDownedTenants: string[];
    degradedTenants: string[];
    unaffectedTenants: string[];
    blastRadiusPercent: number;
  } {
    const crashedNodes = this.assignTenant(poisonTenantId);
    const crashedSet = new Set(crashedNodes);

    const fullyDownedTenants: string[] = [];
    const degradedTenants: string[] = [];
    const unaffectedTenants: string[] = [];

    for (const tenant of candidateTenants) {
      if (tenant === poisonTenantId) continue;
      const shard = this.assignTenant(tenant);
      const deadNodes = shard.filter((node) => crashedSet.has(node)).length;

      if (deadNodes === this.nodesPerShard) {
        fullyDownedTenants.push(tenant);
      } else if (deadNodes > 0) {
        degradedTenants.push(tenant);
      } else {
        unaffectedTenants.push(tenant);
      }
    }

    const otherTenantsCount = candidateTenants.filter((t) => t !== poisonTenantId).length;
    const blastRadiusPercent =
      otherTenantsCount > 0 ? (fullyDownedTenants.length / otherTenantsCount) * 100 : 0;

    return {
      crashedNodes,
      fullyDownedTenants,
      degradedTenants,
      unaffectedTenants,
      blastRadiusPercent,
    };
  }
}
