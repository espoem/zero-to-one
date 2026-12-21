export function canHandleWithoutPooler(
  concurrentConnections: number,
  maxConnections: number,
): boolean {
  return concurrentConnections <= maxConnections;
}
