import { describe, expect, it } from 'vitest';
import type { Sheet } from '../core/models/workbook.model';
import { shiftSheetDimension, sortSheetRows, translateFormula } from './workbook-operations';

describe('workbook operations', () => {
  it('translates relative formula references and marks references outside the sheet', () => {
    expect(translateFormula('=A1+AB2', 1, 2)).toBe('=C2+AD3');
    expect(translateFormula('=A1*2', -1, 0)).toBe('=#REF!*2');
    expect(translateFormula('plain text', 1, 1)).toBe('plain text');
  });

  it('sorts data rows and keeps formulas aligned with their moved cells', () => {
    const sheet: Sheet = {
      id: 'sheet-1',
      name: 'Sheet 1',
      cells: {
        A1: { input: 'Name', style: {} },
        A2: { input: 'zebra', style: {} },
        A3: { input: 'apple', style: {} },
        B2: { input: '=A2', style: {} },
        B3: { input: '=A3', style: {} },
      },
    };

    const rowMapping = sortSheetRows(sheet, 0, 'ascending');

    expect(sheet.cells['A2']?.input).toBe('apple');
    expect(sheet.cells['A3']?.input).toBe('zebra');
    expect(sheet.cells['B2']?.input).toBe('=A2');
    expect(sheet.cells['B3']?.input).toBe('=A3');
    expect(rowMapping.get(1)).toBe(2);
    expect(rowMapping.get(2)).toBe(1);
  });

  it('shifts row contents, formulas, dimensions, sizing, and frozen rows together', () => {
    const sheet: Sheet = {
      id: 'sheet-1',
      name: 'Sheet 1',
      rowCount: 4,
      cells: {
        A2: { input: 'data', style: {} },
        B1: { input: '=A2', style: {} },
      },
      rowHeights: { 1: 30 },
      frozenRows: 2,
    };

    shiftSheetDimension(sheet, 'row', 1, 1);

    expect(sheet.rowCount).toBe(5);
    expect(sheet.cells['A3']?.input).toBe('data');
    expect(sheet.cells['B1']?.input).toBe('=A3');
    expect(sheet.rowHeights).toEqual({ 2: 30 });
    expect(sheet.frozenRows).toBe(3);
  });
});
