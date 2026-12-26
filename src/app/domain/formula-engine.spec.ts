import { describe, expect, it } from 'vitest';
import type { Sheet } from '../core/models/workbook.model';
import { columnIndex, columnLabel, parseCellReference } from './cell-references';
import { createInitialWorkbook } from './initial-workbook';
import { evaluateCell, formatCellValue } from './formula-engine';

describe('cell references', () => {
  it('converts between coordinates and column labels', () => {
    expect(parseCellReference('AA12')).toEqual({ column: 26, row: 11 });
    expect(columnIndex('AA')).toBe(26);
    expect(columnLabel(26)).toBe('AA');
    expect(parseCellReference('A0')).toBeNull();
  });
});

describe('formula engine', () => {
  it('calculates seed workbook totals and margins', () => {
    const sheet = createInitialWorkbook().sheets[0];
    expect(sheet).toBeDefined();
    expect(evaluateCell(sheet!, 'F6')).toBe(1_219_300);
    expect(evaluateCell(sheet!, 'F15')).toBe(602_300);
    expect(formatCellValue(evaluateCell(sheet!, 'F16'), 'percent')).toBe('49.4%');
  });

  it('applies operator precedence, ranges, and number formats', () => {
    const sheet = createSheet({
      A1: { input: '12', style: {} },
      A2: { input: '8', style: {} },
      A3: { input: '=SUM(A1:A2)*2+1', style: { numberFormat: 'currency' } },
    });

    expect(evaluateCell(sheet, 'A3')).toBe(41);
    expect(formatCellValue(evaluateCell(sheet, 'A3'), sheet.cells['A3']?.style.numberFormat)).toBe(
      '$41',
    );
  });

  it('reports circular references, invalid references, and formula errors', () => {
    const sheet = createSheet({
      A1: { input: '=B1', style: {} },
      B1: { input: '=A1', style: {} },
      C1: { input: '=1/0', style: {} },
      D1: { input: '=UNKNOWN(2)', style: {} },
      E1: { input: '=SUM(XFD1:XFD2)', style: {} },
      F1: { input: '=A0', style: {} },
    });

    expect(evaluateCell(sheet, 'A1')).toBe('#CYCLE!');
    expect(evaluateCell(sheet, 'C1')).toBe('#DIV/0!');
    expect(evaluateCell(sheet, 'D1')).toBe('#NAME?');
    expect(evaluateCell(sheet, 'E1')).toBe('#REF!');
    expect(evaluateCell(sheet, 'F1')).toBe('#REF!');
  });

  it('evaluates common aggregate functions and ignores empty cells', () => {
    const sheet = createSheet({
      A1: { input: '2', style: {} },
      A2: { input: '4', style: {} },
      A3: { input: 'note', style: {} },
      B1: { input: '=AVERAGE(A1:A3)', style: {} },
      B2: { input: '=MIN(A1:A3)', style: {} },
      B3: { input: '=MAX(A1:A3)', style: {} },
      B4: { input: '=COUNT(A1:A3)', style: {} },
    });

    expect(evaluateCell(sheet, 'B1')).toBe(3);
    expect(evaluateCell(sheet, 'B2')).toBe(2);
    expect(evaluateCell(sheet, 'B3')).toBe(4);
    expect(evaluateCell(sheet, 'B4')).toBe(2);
  });
});

function createSheet(cells: Sheet['cells']): Sheet {
  return { id: 'test-sheet', name: 'Test', cells };
}
