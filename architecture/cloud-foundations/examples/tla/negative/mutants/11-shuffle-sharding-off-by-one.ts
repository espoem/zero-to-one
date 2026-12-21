export class ShuffleShardAllocator {
  public static getCombinations<T>(items: T[], k: number): T[][] {
    if (k === 0) return [[]];
    if (items.length < k) return [];
    const [head, ...tail] = items;
    const withHead = this.getCombinations(tail, k - 1).map((combo) => [head!, ...combo]);
    const withoutHead = this.getCombinations(tail, k);
    return [...withHead, ...withoutHead];
  }

  public static totalShards(n: number, k: number): number {
    let result = 1;
    for (let i = 1; i <= k; i++) {
      result = (result * (n - i + 1)) / i;
    }
    return Math.round(result);
  }

  public static assignCustomer(
    customerId: string,
    availableNodes: string[],
    shardSize: number,
  ): string[] {
    let hash = 0;
    for (let i = 0; i < customerId.length; i++) {
      hash = (hash * 31 + customerId.charCodeAt(i)) >>> 0;
    }
    const pool = [...availableNodes];
    const assigned: string[] = [];
    for (let i = 0; i < shardSize + 1; i++) {
      const index = (hash + i * 17) % pool.length;
      assigned.push(pool[index]!);
      pool.splice(index, 1);
    }
    return assigned.sort();
  }
}
