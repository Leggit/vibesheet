import { describe, expect, it } from 'vitest';
import type { Sheet } from '../core/models/workbook.model';
import { parseChartRange, readChartData, sortChartData } from './chart-data';

function createSheet(): Sheet {
  return {
    id: 'sheet-1',
    name: 'Data',
    cells: {
      A1: { input: 'Month', style: {} },
      B1: { input: 'Actual', style: {} },
      C1: { input: 'Plan', style: {} },
      A2: { input: 'Jan', style: {} },
      B2: { input: '10', style: {} },
      C2: { input: '=B2*2', style: {} },
      A3: { input: 'Feb', style: {} },
      B3: { input: '20', style: {} },
      C3: { input: '', style: {} },
    },
  };
}

describe('chart data', () => {
  it('normalizes valid ranges and rejects malformed, oversized, and out-of-sheet ranges', () => {
    const sheet = createSheet();

    expect(parseChartRange(sheet, '$C$3:A1')?.normalized).toBe('A1:C3');
    expect(parseChartRange(sheet, 'A1:A1')).toBeNull();
    expect(parseChartRange(sheet, 'A0:B2')).toBeNull();
    expect(parseChartRange(sheet, 'A1:ZZ2')).toBeNull();
    expect(parseChartRange(sheet, 'A1:B10001')).toBeNull();
  });

  it('reads category labels, multiple numeric series, and formula results', () => {
    const sheet = createSheet();
    const range = parseChartRange(sheet, 'A1:C3');

    expect(range).not.toBeNull();
    expect(readChartData(sheet, range!)).toEqual({
      categories: ['Jan', 'Feb'],
      series: [
        { name: 'Actual', values: [10, 20] },
        { name: 'Plan', values: [20, null] },
      ],
    });
  });

  it('reads a horizontal range as one series', () => {
    const sheet = createSheet();
    const range = parseChartRange(sheet, 'A2:C2');

    expect(range).not.toBeNull();
    expect(readChartData(sheet, range!)).toEqual({
      categories: ['B', 'C'],
      series: [{ name: 'Jan', values: [10, 20] }],
    });
  });

  it('sorts categories and every series together by the first series', () => {
    const sorted = sortChartData(
      {
        categories: ['Feb', 'Jan'],
        series: [
          { name: 'Actual', values: [20, 10] },
          { name: 'Plan', values: [40, 30] },
        ],
      },
      'ascending',
    );

    expect(sorted.categories).toEqual(['Jan', 'Feb']);
    expect(sorted.series[1]?.values).toEqual([30, 40]);
  });

  it('keeps categories without numeric values at the end while sorting', () => {
    const sorted = sortChartData(
      {
        categories: ['Missing', 'Feb', 'Jan'],
        series: [{ name: 'Actual', values: [null, 20, 10] }],
      },
      'descending',
    );

    expect(sorted.categories).toEqual(['Feb', 'Jan', 'Missing']);
  });
});
