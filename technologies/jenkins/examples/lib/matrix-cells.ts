/** The axes of a matrix: the name of an axis and its values. */
export type Axes = Readonly<Record<string, readonly string[]>>;
export type Cell = Readonly<Record<string, string>>;

/** One rule of an exclude: the axis must have one of the values, or with `not` none of them. */
export interface AxisRule {
  readonly axis: string;
  readonly values: readonly string[];
  readonly not?: boolean;
}

/** Returns each combination of the axes that no exclude matches completely. */
export function matrixCells(axes: Axes, excludes: readonly (readonly AxisRule[])[] = []): Cell[] {
  let cells: Cell[] = [{}];
  for (const [axis, values] of Object.entries(axes)) {
    cells = cells.flatMap((cell) => values.map((value) => ({ ...cell, [axis]: value })));
  }
  const matches = (cell: Cell, rule: AxisRule): boolean =>
    rule.values.includes(cell[rule.axis] ?? '') !== (rule.not ?? false);
  return cells.filter(
    (cell) => !excludes.some((rules) => rules.every((rule) => matches(cell, rule))),
  );
}
