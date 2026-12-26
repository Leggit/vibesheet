import type { Sheet } from '../core/models/workbook.model';
import {
  columnLabel,
  columnIndex,
  createCellReference,
  sheetColumnCount,
  sheetRowCount,
} from './cell-references';
import { evaluateCell } from './formula-engine';

export interface ChartRange {
  startRow: number;
  startColumn: number;
  endRow: number;
  endColumn: number;
  normalized: string;
}

export interface ChartSeriesData {
  name: string;
  values: (number | null)[];
}

export interface ChartData {
  categories: string[];
  series: ChartSeriesData[];
}

const MAX_CHART_CELLS = 10_000;

export function parseChartRange(sheet: Sheet, range: string): ChartRange | null {
  if (typeof range !== 'string') {
    return null;
  }
  const match = /^\$?([A-Z]+)\$?([1-9]\d*)(?::\$?([A-Z]+)\$?([1-9]\d*))?$/i.exec(range.trim());
  if (!match?.[1] || !match[2]) {
    return null;
  }

  const firstColumn = columnIndex(match[1]);
  const firstRow = Number(match[2]) - 1;
  const secondColumn = match[3] ? columnIndex(match[3]) : firstColumn;
  const secondRow = match[4] ? Number(match[4]) - 1 : firstRow;
  const startRow = Math.min(firstRow, secondRow);
  const startColumn = Math.min(firstColumn, secondColumn);
  const endRow = Math.max(firstRow, secondRow);
  const endColumn = Math.max(firstColumn, secondColumn);
  const rows = endRow - startRow + 1;
  const columns = endColumn - startColumn + 1;

  if (
    startRow < 0 ||
    startColumn < 0 ||
    endRow >= sheetRowCount(sheet) ||
    endColumn >= sheetColumnCount(sheet) ||
    rows * columns > MAX_CHART_CELLS ||
    rows * columns < 2
  ) {
    return null;
  }

  const first = createCellReference(startRow, startColumn);
  const last = createCellReference(endRow, endColumn);
  return {
    startRow,
    startColumn,
    endRow,
    endColumn,
    normalized: first === last ? first : `${first}:${last}`,
  };
}

export function readChartData(sheet: Sheet, range: ChartRange): ChartData {
  const rowCount = range.endRow - range.startRow + 1;
  const columnCount = range.endColumn - range.startColumn + 1;
  const header = (column: number): string =>
    cellText(sheet, createCellReference(range.startRow, range.startColumn + column)) ||
    `Series ${column}`;

  if (rowCount === 1 && columnCount > 1) {
    const categories = Array.from({ length: columnCount - 1 }, (_, index) =>
      columnLabel(range.startColumn + index + 1),
    );
    return {
      categories,
      series: [
        {
          name:
            cellText(sheet, createCellReference(range.startRow, range.startColumn)) || 'Series 1',
          values: categories.map((_, index) =>
            numericCell(sheet, createCellReference(range.startRow, range.startColumn + index + 1)),
          ),
        },
      ].filter((candidate) => candidate.values.some((value) => value !== null)),
    };
  }

  if (rowCount < 2) {
    return { categories: [], series: [] };
  }

  const singleColumn = columnCount === 1;
  const categories = Array.from({ length: rowCount - 1 }, (_, index) => {
    const row = range.startRow + index + 1;
    return singleColumn
      ? String(row + 1)
      : cellText(sheet, createCellReference(row, range.startColumn)) || String(row + 1);
  });
  const seriesCount = singleColumn ? 1 : columnCount - 1;
  const series = Array.from({ length: seriesCount }, (_, index) => {
    const sourceColumn = range.startColumn + (singleColumn ? 0 : index + 1);
    return {
      name: singleColumn ? header(0) : header(index + 1),
      values: categories.map((_, rowIndex) =>
        numericCell(sheet, createCellReference(range.startRow + rowIndex + 1, sourceColumn)),
      ),
    };
  }).filter((candidate) => candidate.values.some((value) => value !== null));

  return { categories, series };
}

export function sortChartData(
  data: ChartData,
  order: 'none' | 'ascending' | 'descending',
): ChartData {
  if (order === 'none' || !data.series[0]) {
    return data;
  }

  const sortedIndexes = data.categories
    .map((_, index) => index)
    .sort((left, right) => {
      const leftValue = data.series[0]?.values[left] ?? null;
      const rightValue = data.series[0]?.values[right] ?? null;
      if (leftValue === null) {
        return rightValue === null ? 0 : 1;
      }
      if (rightValue === null) {
        return -1;
      }
      return order === 'ascending' ? leftValue - rightValue : rightValue - leftValue;
    });

  return {
    categories: sortedIndexes.map((index) => data.categories[index] ?? ''),
    series: data.series.map((item) => ({
      ...item,
      values: sortedIndexes.map((index) => item.values[index] ?? null),
    })),
  };
}

function cellText(sheet: Sheet, reference: string): string {
  const value = evaluateCell(sheet, reference);
  return typeof value === 'number' ? String(value) : value.trim();
}

function numericCell(sheet: Sheet, reference: string): number | null {
  const value = evaluateCell(sheet, reference);
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (!value.trim() || value.startsWith('#')) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
