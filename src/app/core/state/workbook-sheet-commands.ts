import type { CellReference } from '../models/cell.model';
import type { Sheet } from '../models/workbook.model';
import {
  COLUMN_COUNT,
  MAX_COLUMN_COUNT,
  MAX_ROW_COUNT,
  ROW_COUNT,
  columnLabel,
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from '../../domain/cell-references';
import { shiftSheetDimension, sortSheetRows } from '../../domain/workbook-operations';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

export class WorkbookSheetCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  setColumnWidth(column: number, width: number): void {
    const normalized = Math.max(48, Math.min(500, Math.round(width)));
    this.context.transact('Resized column', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      sheet.columnWidths = { ...sheet.columnWidths, [column]: normalized };
    });
  }

  setRowHeight(row: number, height: number): void {
    const normalized = Math.max(20, Math.min(120, Math.round(height)));
    this.context.transact('Resized row', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      sheet.rowHeights = { ...sheet.rowHeights, [row]: normalized };
    });
  }

  insertRow(): boolean {
    return this.changeDimension('row', 1);
  }

  deleteRow(): boolean {
    return this.changeDimension('row', -1);
  }

  insertColumn(): boolean {
    return this.changeDimension('column', 1);
  }

  deleteColumn(): boolean {
    return this.changeDimension('column', -1);
  }

  setFrozenRows(count: number): void {
    this.context.transact('Changed frozen rows', (workbook) => {
      this.context.findSheet(workbook).frozenRows = Math.max(
        0,
        Math.min(this.context.rowCount() - 1, count),
      );
    });
  }

  setFrozenColumns(count: number): void {
    this.context.transact('Changed frozen columns', (workbook) => {
      this.context.findSheet(workbook).frozenColumns = Math.max(
        0,
        Math.min(this.context.columnCount() - 1, count),
      );
    });
  }

  isRowVisible(row: number): boolean {
    if (row === 0 || !this.filterEnabled()) {
      return true;
    }
    const sheet = this.context.activeSheet();
    const filters = sheet?.filters;
    if (!sheet || !filters) {
      return true;
    }
    return Object.entries(filters).every(([column, expected]) => {
      const reference = createCellReference(row, Number(column));
      return this.context.displayCell(reference) === expected;
    });
  }

  filterOptions(column: number): string[] {
    const sheet = this.context.activeSheet();
    if (!sheet) {
      return [];
    }
    const values = new Set<string>();
    for (let row = 1; row < sheetRowCount(sheet); row += 1) {
      const value = this.context.displayCell(createCellReference(row, column));
      if (value) {
        values.add(value);
      }
    }
    return [...values].sort((first, second) => first.localeCompare(second));
  }

  setFilter(column: number, value: string): void {
    this.context.transact(value ? 'Filtered rows' : 'Cleared filter', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      const filters = { ...sheet.filters };
      if (value) {
        filters[column] = value;
      } else {
        delete filters[column];
      }
      sheet.filters = filters;
    });
    this.context.ensureActiveSelectionVisible();
  }

  filterEnabled(): boolean {
    return this.context.activeSheet()?.filterEnabled ?? false;
  }

  getFilter(column: number): string {
    return this.context.activeSheet()?.filters?.[column] ?? '';
  }

  setFilterEnabled(enabled: boolean): void {
    this.context.transact(enabled ? 'Enabled filters' : 'Disabled filters', (workbook) => {
      this.context.findSheet(workbook).filterEnabled = enabled;
    });
    this.context.ensureActiveSelectionVisible();
  }

  sortByColumn(column: number, direction: 'ascending' | 'descending'): void {
    this.context.transact(`Sorted column ${columnLabel(column)} ${direction}`, (workbook) => {
      const sheet = this.context.findSheet(workbook);
      const rowMapping = sortSheetRows(sheet, column, direction);
      const active = parseCellReference(this.context.activeCell());
      if (active && rowMapping.has(active.row)) {
        this.context.setActiveCell(createCellReference(rowMapping.get(active.row)!, active.column));
      }
    });
  }

  private changeDimension(axis: 'row' | 'column', direction: 1 | -1): boolean {
    const currentSheet = this.context.activeSheet();
    const current = parseCellReference(this.context.activeCell());
    if (!currentSheet || !current) {
      return false;
    }
    const count = axis === 'row' ? sheetRowCount(currentSheet) : sheetColumnCount(currentSheet);
    const maximum = axis === 'row' ? MAX_ROW_COUNT : MAX_COLUMN_COUNT;
    if ((direction > 0 && count >= maximum) || (direction < 0 && count <= 1)) {
      return false;
    }

    const selectedIndex = axis === 'row' ? current.row : current.column;
    this.context.transact(`${direction > 0 ? 'Inserted' : 'Deleted'} ${axis}`, (workbook) => {
      shiftSheetDimension(this.context.findSheet(workbook), axis, selectedIndex, direction);
    });

    const nextIndex = selectedIndex + (direction > 0 ? 1 : 0);
    const reference =
      axis === 'row'
        ? createCellReference(Math.min(nextIndex, this.context.rowCount() - 1), current.column)
        : createCellReference(current.row, Math.min(nextIndex, this.context.columnCount() - 1));
    this.context.setActiveCell(reference);
    this.context.clearRangeAnchor();
    return true;
  }
}
