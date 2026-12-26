import type { SpreadsheetCell } from '../core/models/cell.model';
import type { Sheet } from '../core/models/workbook.model';
import { createCellReference, sheetColumnCount, sheetRowCount } from './cell-references';
import { evaluateCell, formatCellValue } from './formula-engine';

export function escapeCsvValue(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function exportSheetCsv(sheet: Sheet): string {
  const rowCount = sheetRowCount(sheet);
  const columnCount = sheetColumnCount(sheet);
  const rows: string[] = [];
  for (let row = 0; row < rowCount; row += 1) {
    const values: string[] = [];
    for (let column = 0; column < columnCount; column += 1) {
      const reference = createCellReference(row, column);
      const cell = sheet.cells[reference];
      const value = cell?.input.startsWith('=')
        ? cell.input
        : formatCellValue(evaluateCell(sheet, reference), cell?.style.numberFormat);
      values.push(escapeCsvValue(value));
    }
    rows.push(values.join(','));
  }
  return rows.join('\r\n');
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  row.push(value.replace(/\r$/, ''));
  rows.push(row);
  return rows;
}

export function csvToCells(rows: readonly (readonly string[])[]): Record<string, SpreadsheetCell> {
  const cells: Record<string, SpreadsheetCell> = {};
  rows.forEach((values, row) => {
    values.forEach((input, column) => {
      if (input !== '') {
        cells[createCellReference(row, column)] = { input, style: {} };
      }
    });
  });
  return cells;
}
