import type { CellCoordinate, CellReference } from '../core/models/cell.model';

export const ROW_COUNT = 10_000;
export const COLUMN_COUNT = 18;
export const MAX_ROW_COUNT = 20_000;
export const MAX_COLUMN_COUNT = 100;

export function sheetRowCount(sheet: { rowCount?: number }): number {
  return sheet.rowCount ?? ROW_COUNT;
}

export function sheetColumnCount(sheet: { columnCount?: number }): number {
  return sheet.columnCount ?? COLUMN_COUNT;
}

export function columnLabel(index: number): string {
  let label = '';
  let value = index + 1;

  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }

  return label;
}

export function columnIndex(label: string): number {
  return (
    [...label.toUpperCase()].reduce(
      (index, character) => index * 26 + character.charCodeAt(0) - 64,
      0,
    ) - 1
  );
}

export function createCellReference(row: number, column: number): CellReference {
  return `${columnLabel(column)}${row + 1}`;
}

export function parseCellReference(reference: string): CellCoordinate | null {
  const match = /^([A-Z]+)([1-9]\d*)$/i.exec(reference.trim());
  if (!match?.[1] || !match[2]) {
    return null;
  }

  return { column: columnIndex(match[1]), row: Number(match[2]) - 1 };
}
