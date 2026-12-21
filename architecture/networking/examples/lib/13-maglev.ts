import crypto from 'node:crypto';

/**
 * Simplified Google Maglev Consistent Hashing Lookup Table (ACM EuroSys 2016)
 */
export class MaglevLookupTable {
  readonly M: number; // Prime table size
  private backends: string[];
  private lookupTable: number[]; // Index into backends array

  constructor(backends: string[], tableSize = 1009) {
    // 1009 is prime
    this.backends = [...backends];
    this.M = tableSize;
    this.lookupTable = new Array(this.M).fill(-1);
    this.populateTable();
  }

  private hashOffset(name: string): number {
    const hash = crypto.createHash('md5').update(`offset:${name}`).digest();
    return hash.readUInt32BE(0) % this.M;
  }

  private hashSkip(name: string): number {
    const hash = crypto.createHash('sha256').update(`skip:${name}`).digest();
    return (hash.readUInt32BE(0) % (this.M - 1)) + 1;
  }

  private generatePermutations(): number[][] {
    const permutations: number[][] = [];
    for (let i = 0; i < this.backends.length; i++) {
      const name = this.backends[i]!;
      const offset = this.hashOffset(name);
      const skip = this.hashSkip(name);
      const perm = new Array(this.M);
      for (let j = 0; j < this.M; j++) {
        perm[j] = (offset + j * skip) % this.M;
      }
      permutations.push(perm);
    }
    return permutations;
  }

  private populateTable(): void {
    const permutations = this.generatePermutations();
    const next = new Array(this.backends.length).fill(0);
    let filledSlots = 0;

    while (filledSlots < this.M) {
      for (let i = 0; i < this.backends.length; i++) {
        let c = permutations[i]![next[i]!]!;
        while (this.lookupTable[c] !== -1) {
          next[i]++;
          c = permutations[i]![next[i]!]!;
        }
        this.lookupTable[c] = i;
        next[i]++;
        filledSlots++;
        if (filledSlots === this.M) break;
      }
    }
  }

  lookup(packet5Tuple: string): string {
    const hash = crypto.createHash('sha1').update(packet5Tuple).digest();
    const index = hash.readUInt32BE(0) % this.M;
    const backendIndex = this.lookupTable[index]!;
    return this.backends[backendIndex]!;
  }

  getTable(): number[] {
    return [...this.lookupTable];
  }
}
