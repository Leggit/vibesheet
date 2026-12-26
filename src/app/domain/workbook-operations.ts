import type { CellReference, SpreadsheetCell } from '../core/models/cell.model';
import type { Sheet } from '../core/models/workbook.model';
import {
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from './cell-references';
import { evaluateCell } from './formula-engine';

export function numericValue(value: string | number): number | null {
  if (typeof value === 'string' && (!value.trim() || value.startsWith('#'))) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function translateFormula(input: string, rowDelta: number, columnDelta: number): string {
  if (!input.startsWith('=')) {
    return input;
  }
  return rewriteFormulaReferences(input, (reference) => {
    const coordinate = parseCellReference(reference);
    if (!coordinate) {
      return '#REF!';
    }
    const row = coordinate.row + rowDelta;
    const column = coordinate.column + columnDelta;
    return row < 0 || column < 0 ? '#REF!' : createCellReference(row, column);
  });
}

export function rewriteFormulaReferences(
  input: string,
  rewrite: (reference: string) => string,
): string {
  if (!input.startsWith('=')) {
    return input;
  }
  return input.replace(/([A-Z]+)([1-9]\d*)/gi, (reference) => rewrite(reference.toUpperCase()));
}

export function copyCell(
  sheet: Sheet,
  sourceRow: number,
  sourceColumn: number,
  targetRow: number,
  targetColumn: number,
): void {
  const sourceReference = createCellReference(sourceRow, sourceColumn);
  const targetReference = createCellReference(targetRow, targetColumn);
  const source = sheet.cells[sourceReference];
  if (!source) {
    delete sheet.cells[targetReference];
    return;
  }
  sheet.cells[targetReference] = {
    input: translateFormula(source.input, targetRow - sourceRow, targetColumn - sourceColumn),
    style: structuredClone(source.style),
  };
}

export function remapSheetRows(sheet: Sheet, rowMapping: ReadonlyMap<number, number>): void {
  const cells: Sheet['cells'] = {};
  for (const [reference, cell] of Object.entries(sheet.cells)) {
    const coordinate = parseCellReference(reference);
    if (!coordinate) {
      cells[reference] = cell;
      continue;
    }
    const row = rowMapping.get(coordinate.row) ?? coordinate.row;
    const nextReference = createCellReference(row, coordinate.column);
    cells[nextReference] = {
      ...cell,
      input: rewriteFormulaReferences(cell.input, (target) => {
        const parsed = parseCellReference(target);
        const mappedRow = parsed ? rowMapping.get(parsed.row) : undefined;
        return parsed && mappedRow !== undefined
          ? createCellReference(mappedRow, parsed.column)
          : target;
      }),
    };
  }
  sheet.cells = cells;
}

export function sortSheetRows(
  sheet: Sheet,
  column: number,
  direction: 'ascending' | 'descending',
): ReadonlyMap<number, number> {
  const lastRow = Object.keys(sheet.cells).reduce((last, reference) => {
    const coordinate = parseCellReference(reference);
    return coordinate ? Math.max(last, coordinate.row) : last;
  }, 0);
  if (lastRow < 2) {
    return new Map();
  }

  const rows = Array.from({ length: lastRow }, (_, index) => index + 1);
  const originalOrder = [...rows];
  rows.sort((first, second) => {
    const firstValue = evaluateCell(sheet, createCellReference(first, column));
    const secondValue = evaluateCell(sheet, createCellReference(second, column));
    const firstNumber = numericValue(firstValue);
    const secondNumber = numericValue(secondValue);
    const comparison =
      firstNumber !== null && secondNumber !== null
        ? firstNumber - secondNumber
        : String(firstValue).localeCompare(String(secondValue), undefined, { numeric: true });
    return (direction === 'ascending' ? comparison : -comparison) || first - second;
  });

  const rowMapping = new Map<number, number>();
  originalOrder.forEach((oldRow, index) => rowMapping.set(oldRow, rows[index] ?? oldRow));
  remapSheetRows(sheet, rowMapping);
  return rowMapping;
}

export function shiftSheetDimension(
  sheet: Sheet,
  axis: 'row' | 'column',
  index: number,
  direction: 1 | -1,
): void {
  const cells: Sheet['cells'] = {};
  for (const [reference, cell] of Object.entries(sheet.cells)) {
    const coordinate = parseCellReference(reference);
    if (!coordinate) {
      cells[reference] = cell;
      continue;
    }
    const targetIndex = axis === 'row' ? coordinate.row : coordinate.column;
    if (direction < 0 && targetIndex === index) {
      continue;
    }
    const shiftedIndex = targetIndex >= index ? targetIndex + direction : targetIndex;
    const row = axis === 'row' ? shiftedIndex : coordinate.row;
    const column = axis === 'column' ? shiftedIndex : coordinate.column;
    const nextReference = createCellReference(row, column);
    cells[nextReference] = {
      ...cell,
      input: rewriteFormulaReferences(cell.input, (target) => {
        const parsed = parseCellReference(target);
        if (!parsed) {
          return '#REF!';
        }
        const referenceIndex = axis === 'row' ? parsed.row : parsed.column;
        if (direction < 0 && referenceIndex === index) {
          return '#REF!';
        }
        const nextReferenceIndex =
          referenceIndex >= index ? referenceIndex + direction : referenceIndex;
        return axis === 'row'
          ? createCellReference(nextReferenceIndex, parsed.column)
          : createCellReference(parsed.row, nextReferenceIndex);
      }),
    };
  }
  sheet.cells = cells;

  const dimensionKey = axis === 'row' ? 'rowCount' : 'columnCount';
  sheet[dimensionKey] =
    (axis === 'row' ? sheetRowCount(sheet) : sheetColumnCount(sheet)) + direction;

  const sizesKey = axis === 'row' ? 'rowHeights' : 'columnWidths';
  const sizes = sheet[sizesKey];
  if (sizes) {
    const shiftedSizes: Record<number, number> = {};
    for (const [sizeIndex, size] of Object.entries(sizes)) {
      const currentIndex = Number(sizeIndex);
      if (direction < 0 && currentIndex === index) {
        continue;
      }
      shiftedSizes[currentIndex >= index ? currentIndex + direction : currentIndex] = size;
    }
    sheet[sizesKey] = shiftedSizes;
  }

  if (axis === 'row') {
    const frozen = sheet.frozenRows ?? 0;
    sheet.frozenRows =
      direction > 0 && index < frozen
        ? frozen + 1
        : direction < 0 && index < frozen
          ? frozen - 1
          : frozen;
  } else {
    const frozen = sheet.frozenColumns ?? 0;
    sheet.frozenColumns =
      direction > 0 && index < frozen
        ? frozen + 1
        : direction < 0 && index < frozen
          ? frozen - 1
          : frozen;

    if (sheet.filters) {
      const shiftedFilters: Record<number, string> = {};
      for (const [filterIndex, value] of Object.entries(sheet.filters)) {
        const currentIndex = Number(filterIndex);
        if (direction < 0 && currentIndex === index) {
          continue;
        }
        shiftedFilters[currentIndex >= index ? currentIndex + direction : currentIndex] = value;
      }
      sheet.filters = shiftedFilters;
    }
  }
}

export function mutableCell(sheet: Sheet, reference: CellReference): SpreadsheetCell {
  const current = sheet.cells[reference] ?? { input: '', style: {} };
  const cell = { input: current.input, style: { ...current.style } };
  sheet.cells[reference] = cell;
  return cell;
}
