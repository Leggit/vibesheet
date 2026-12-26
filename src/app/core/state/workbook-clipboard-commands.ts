import type { CellReference } from '../models/cell.model';
import {
  MAX_COLUMN_COUNT,
  MAX_ROW_COUNT,
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from '../../domain/cell-references';
import { copyCell, mutableCell, translateFormula } from '../../domain/workbook-operations';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

export class WorkbookClipboardCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  selectionValues(): string[][] {
    const bounds = this.context.selectionBounds();
    const sheet = this.context.activeSheet();
    if (!bounds || !sheet) {
      return [];
    }
    const count = (bounds.maxRow - bounds.minRow + 1) * (bounds.maxColumn - bounds.minColumn + 1);
    if (count > 100_000) {
      this.context.setValidationError('Copy selections of 100,000 cells or fewer.');
      return [];
    }
    return Array.from({ length: bounds.maxRow - bounds.minRow + 1 }, (_, rowOffset) =>
      Array.from({ length: bounds.maxColumn - bounds.minColumn + 1 }, (_, columnOffset) => {
        const reference = createCellReference(
          bounds.minRow + rowOffset,
          bounds.minColumn + columnOffset,
        );
        return sheet.cells[reference]?.input ?? '';
      }),
    );
  }

  selectionOrigin(): CellReference {
    const bounds = this.context.selectionBounds();
    return createCellReference(bounds?.minRow ?? 0, bounds?.minColumn ?? 0);
  }

  pasteText(text: string, sourceOrigin?: CellReference): void {
    const rows = text
      .replace(/\r\n?/g, '\n')
      .replace(/\n$/, '')
      .split('\n')
      .map((row) => row.split('\t'));
    const origin = parseCellReference(this.context.activeCell());
    const sheet = this.context.activeSheet();
    if (!origin || !sheet) {
      return;
    }
    const height = rows.length;
    const width = rows.reduce((maximum, row) => Math.max(maximum, row.length), 0);
    const source = sourceOrigin ? parseCellReference(sourceOrigin) : null;
    if (sourceOrigin && !source) {
      this.context.setValidationError('The copied range origin is invalid.');
      return;
    }
    if (
      origin.row + height > MAX_ROW_COUNT ||
      origin.column + width > MAX_COLUMN_COUNT ||
      height * width > 100_000
    ) {
      this.context.setValidationError('The pasted range exceeds the sheet size limit.');
      return;
    }
    for (let rowOffset = 0; rowOffset < height; rowOffset += 1) {
      for (let columnOffset = 0; columnOffset < (rows[rowOffset]?.length ?? 0); columnOffset += 1) {
        const destination = createCellReference(
          origin.row + rowOffset,
          origin.column + columnOffset,
        );
        const value = rows[rowOffset]?.[columnOffset] ?? '';
        if (!this.context.isValidCellInput(destination, value)) {
          this.context.setValidationError(`Paste rejected by validation at ${destination}.`);
          return;
        }
      }
    }
    const rowDelta = source ? origin.row - source.row : 0;
    const columnDelta = source ? origin.column - source.column : 0;
    this.context.setValidationError(null);
    this.context.transact('Pasted cells', (workbook) => {
      const target = this.context.findSheet(workbook);
      target.rowCount = Math.max(sheetRowCount(target), origin.row + height);
      target.columnCount = Math.max(sheetColumnCount(target), origin.column + width);
      rows.forEach((values, rowOffset) =>
        values.forEach((value, columnOffset) => {
          const destination = createCellReference(
            origin.row + rowOffset,
            origin.column + columnOffset,
          );
          mutableCell(target, destination).input = translateFormula(value, rowDelta, columnDelta);
        }),
      );
    });
  }

  fillSelection(direction: 'down' | 'right'): void {
    const bounds = this.context.selectionBounds();
    if (!bounds || !this.context.canMutateSelection()) {
      return;
    }
    this.context.transact(`Filled selection ${direction}`, (workbook) => {
      const sheet = this.context.findSheet(workbook);
      if (direction === 'down') {
        for (let row = bounds.minRow + 1; row <= bounds.maxRow; row += 1) {
          for (let column = bounds.minColumn; column <= bounds.maxColumn; column += 1) {
            copyCell(sheet, bounds.minRow, column, row, column);
          }
        }
      } else {
        for (let column = bounds.minColumn + 1; column <= bounds.maxColumn; column += 1) {
          for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
            copyCell(sheet, row, bounds.minColumn, row, column);
          }
        }
      }
    });
  }
}
