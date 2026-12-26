export type Point = readonly number[];

export interface Clustering {
  readonly centers: number[][];
  readonly labels: number[];
  /** Sum of squared distances after every assignment step. It never grows. */
  readonly inertias: number[];
}

export interface Split {
  readonly feature: number;
  /** Rows with `value <= threshold` go left. */
  readonly threshold: number;
  readonly impurity: number;
}

export function squaredDistance(a: Point, b: Point): number {
  return a.reduce((sum, value, axis) => sum + (value - b[axis]!) ** 2, 0);
}

function nearest(point: Point, centers: readonly Point[]): number {
  let best = 0;
  for (let c = 1; c < centers.length; c += 1) {
    if (squaredDistance(point, centers[c]!) < squaredDistance(point, centers[best]!)) best = c;
  }
  return best;
}

/** Lloyd's algorithm from given start centers. A center without points stays where it is. */
export function kMeans(points: readonly Point[], start: readonly Point[]): Clustering {
  if (start.length === 0 || points.length < start.length) {
    throw new RangeError('need at least one center and one point for each center');
  }
  const centers = start.map((center) => [...center]);
  const inertias: number[] = [];
  let labels: number[] = [];
  for (;;) {
    const assigned = points.map((point) => nearest(point, centers));
    inertias.push(
      points.reduce((sum, point, i) => sum + squaredDistance(point, centers[assigned[i]!]!), 0),
    );
    if (assigned.every((label, i) => label === labels[i])) {
      return { centers, labels: assigned, inertias };
    }
    labels = assigned;
    for (const [c, center] of centers.entries()) {
      const members = points.filter((_, i) => assigned[i] === c);
      if (members.length === 0) continue;
      for (const axis of center.keys()) {
        center[axis] = members.reduce((sum, member) => sum + member[axis]!, 0) / members.length;
      }
    }
  }
}

export function gini(counts: readonly number[]): number {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return 0;
  return 1 - counts.reduce((sum, count) => sum + (count / total) ** 2, 0);
}

/** The split with the lowest weighted Gini impurity, or `undefined` when no split separates rows. */
export function bestGiniSplit(
  rows: readonly Point[],
  labels: readonly number[],
  classes: number,
): Split | undefined {
  let best: Split | undefined;
  const features = rows[0]?.length ?? 0;
  for (let feature = 0; feature < features; feature += 1) {
    const order = [...rows.keys()].sort((a, b) => rows[a]![feature]! - rows[b]![feature]!);
    const left = Array.from({ length: classes }, () => 0);
    const right = Array.from({ length: classes }, () => 0);
    for (const label of labels) right[label]! += 1;
    for (let i = 0; i + 1 < order.length; i += 1) {
      const label = labels[order[i]!]!;
      left[label]! += 1;
      right[label]! -= 1;
      const value = rows[order[i]!]![feature]!;
      const next = rows[order[i + 1]!]![feature]!;
      if (value === next) continue;
      const leftSize = i + 1;
      const rightSize = order.length - leftSize;
      const impurity = (leftSize * gini(left) + rightSize * gini(right)) / order.length;
      if (best === undefined || impurity < best.impurity) {
        best = { feature, threshold: value + (next - value) / 2, impurity };
      }
    }
  }
  return best;
}
