import { signal } from '@angular/core';
import type { CellReference } from '../models/cell.model';
import type { Sheet } from '../models/workbook.model';
import {
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from '../../domain/cell-references';
import { numericValue } from '../../domain/workbook-operations';
import { evaluateCell } from '../../domain/formula-engine';

export interface EditDraft {
  readonly reference: CellReference;
  readonly value: string;
}

export type EditSource = 'grid' | 'formula-bar';

export class WorkbookSelectionState {
  readonly activeCell = signal<CellReference>('B3');
  readonly rangeAnchor = signal<CellReference | null>(null);
  readonly editDraft = signal<EditDraft | null>(null);
  readonly editSource = signal<EditSource | null>(null);

  selectCell(reference: CellReference, sheet: Sheet | null, extend = false): boolean {
    const coordinate = parseCellReference(reference);
    if (
      !coordinate ||
      !sheet ||
      coordinate.row >= sheetRowCount(sheet) ||
      coordinate.column >= sheetColumnCount(sheet)
    ) {
      return false;
    }

    if (extend) {
      this.rangeAnchor.update((anchor) => anchor ?? this.activeCell());
    } else {
      this.rangeAnchor.set(null);
    }
    this.activeCell.set(reference.toUpperCase());
    return true;
  }

  isSelected(reference: CellReference): boolean {
    const anchor = this.rangeAnchor();
    if (!anchor) {
      return reference === this.activeCell();
    }

    const cell = parseCellReference(reference);
    const first = parseCellReference(anchor);
    const last = parseCellReference(this.activeCell());
    return Boolean(
      cell &&
      first &&
      last &&
      cell.column >= Math.min(first.column, last.column) &&
      cell.column <= Math.max(first.column, last.column) &&
      cell.row >= Math.min(first.row, last.row) &&
      cell.row <= Math.max(first.row, last.row),
    );
  }

  moveSelection(sheet: Sheet | null, rowDelta: number, columnDelta: number, extend = false): void {
    const current = parseCellReference(this.activeCell());
    if (!current || !sheet) {
      return;
    }
    const row = Math.max(0, Math.min(sheetRowCount(sheet) - 1, current.row + rowDelta));
    const column = Math.max(0, Math.min(sheetColumnCount(sheet) - 1, current.column + columnDelta));
    this.selectCell(createCellReference(row, column), sheet, extend);
  }

  selectRange(anchor: CellReference, focus: CellReference, sheet: Sheet | null): boolean {
    if (!this.selectCell(anchor, sheet) || !this.selectCell(focus, sheet, true)) {
      return false;
    }
    this.rangeAnchor.set(anchor.toUpperCase());
    return true;
  }

  extendRange(reference: CellReference, sheet: Sheet | null): boolean {
    if (!this.rangeAnchor()) {
      this.rangeAnchor.set(this.activeCell());
    }
    return this.selectCell(reference, sheet, true);
  }

  beginEdit(value: string, source: EditSource = 'grid'): void {
    this.editDraft.set({ reference: this.activeCell(), value });
    this.editSource.set(source);
  }

  updateEditDraft(value: string): void {
    const draft = this.editDraft();
    if (draft) {
      this.editDraft.set({ ...draft, value });
    }
  }

  cancelEdit(): void {
    this.editDraft.set(null);
    this.editSource.set(null);
  }

  selectionBounds() {
    const anchor = parseCellReference(this.rangeAnchor() ?? this.activeCell());
    const focus = parseCellReference(this.activeCell());
    if (!anchor || !focus) {
      return null;
    }
    return {
      minRow: Math.min(anchor.row, focus.row),
      maxRow: Math.max(anchor.row, focus.row),
      minColumn: Math.min(anchor.column, focus.column),
      maxColumn: Math.max(anchor.column, focus.column),
    };
  }

  forEachSelected(action: (reference: CellReference) => void): void {
    const bounds = this.selectionBounds();
    if (!bounds) {
      return;
    }
    for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
      for (let column = bounds.minColumn; column <= bounds.maxColumn; column += 1) {
        action(createCellReference(row, column));
      }
    }
  }

  summary(sheet: Sheet | null): string {
    const anchor = this.rangeAnchor();
    const focus = this.activeCell();
    if (!sheet) {
      return '';
    }
    if (!anchor || anchor === focus) {
      const number = numericValue(evaluateCell(sheet, focus));
      return number === null ? '' : `Value: ${number}`;
    }

    const first = parseCellReference(anchor);
    const last = parseCellReference(focus);
    if (!first || !last) {
      return '';
    }

    const rowCount = Math.abs(last.row - first.row) + 1;
    const columnCount = Math.abs(last.column - first.column) + 1;
    if (rowCount * columnCount > 10_000) {
      return `${new Intl.NumberFormat('en-US').format(rowCount * columnCount)} cells selected`;
    }

    let sum = 0;
    let count = 0;
    for (let row = Math.min(first.row, last.row); row <= Math.max(first.row, last.row); row += 1) {
      for (
        let column = Math.min(first.column, last.column);
        column <= Math.max(first.column, last.column);
        column += 1
      ) {
        const number = numericValue(evaluateCell(sheet, createCellReference(row, column)));
        if (number !== null) {
          sum += number;
          count += 1;
        }
      }
    }

    return `${count} numeric cells · Sum: ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(sum)}`;
  }

  clearRangeAnchor(): void {
    this.rangeAnchor.set(null);
  }
}
