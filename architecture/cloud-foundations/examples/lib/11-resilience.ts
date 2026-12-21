export interface Cell {
  cellId: string;
  controlPlaneIndependent: boolean;
  dataPlaneIndependent: boolean;
  activeCustomers: number;
}

export function operationalCellsAfterFailure(cells: Cell[], failedCellId: string): Cell[] {
  return cells.filter(
    (cell) =>
      cell.cellId !== failedCellId && cell.controlPlaneIndependent && cell.dataPlaneIndependent,
  );
}
