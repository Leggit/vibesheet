import type { Sheet, Workbook } from '../models/workbook.model';
import { MAX_COLUMN_COUNT, MAX_ROW_COUNT } from '../../domain/cell-references';
import { csvToCells, exportSheetCsv, parseCsv } from '../../domain/csv-workbook';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

export class WorkbookFileCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  exportSheetCsv(): string {
    const sheet = this.context.activeSheet();
    return sheet ? exportSheetCsv(sheet) : '';
  }

  importCsv(text: string): boolean {
    if (!this.context.activeSheet()) {
      return false;
    }
    const rows = parseCsv(text);
    if (!rows.length || rows.length > MAX_ROW_COUNT || rows[0].length > MAX_COLUMN_COUNT) {
      this.context.setValidationError('The CSV is outside the supported sheet size.');
      return false;
    }
    const width = rows.reduce((maximum, row) => Math.max(maximum, row.length), 0);
    if (rows.length * width > 100_000) {
      this.context.setValidationError('CSV imports are limited to 100,000 cells.');
      return false;
    }
    this.context.setValidationError(null);
    this.context.transact('Imported CSV', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      sheet.cells = csvToCells(rows);
      sheet.rowCount = Math.max(rows.length, 1);
      sheet.columnCount = Math.max(width, 1);
      sheet.columnWidths = {};
      sheet.rowHeights = {};
      sheet.frozenRows = 0;
      sheet.frozenColumns = 0;
      sheet.filterEnabled = false;
      sheet.filters = {};
      for (const chart of workbook.charts ?? []) {
        if (chart.sheetId === sheet.id) {
          chart.range = 'A1';
        }
      }
    });
    return true;
  }

  exportWorkbookJson(): string {
    const workbook = this.context.workbook();
    return workbook ? JSON.stringify(workbook, null, 2) : '';
  }

  restoreWorkbookJson(text: string): boolean {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.context.setValidationError('The workbook backup is not valid JSON.');
      return false;
    }
    if (!isValidWorkbookJson(parsed)) {
      this.context.setValidationError('The file is not a supported Northstar workbook.');
      return false;
    }
    this.context.setValidationError(null);
    this.context.restoreWorkbookBackup(parsed);
    return true;
  }
}

function isValidWorkbookJson(value: unknown): value is Workbook {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Partial<Workbook>;
  if (
    candidate.schemaVersion !== 1 ||
    typeof candidate.id !== 'string' ||
    typeof candidate.title !== 'string' ||
    typeof candidate.activeSheetId !== 'string' ||
    !Array.isArray(candidate.sheets) ||
    candidate.sheets.length === 0 ||
    !Array.isArray(candidate.activity)
  ) {
    return false;
  }
  return candidate.sheets.every(
    (sheet: Sheet) =>
      !!sheet &&
      typeof sheet.id === 'string' &&
      typeof sheet.name === 'string' &&
      !!sheet.cells &&
      typeof sheet.cells === 'object',
  );
}
