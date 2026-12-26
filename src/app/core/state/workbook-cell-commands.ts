import type {
  CellAlignment,
  CellBorder,
  CellReference,
  CellStyle,
  NumberFormat,
} from '../models/cell.model';
import { mutableCell } from '../../domain/workbook-operations';
import { parseCellReference } from '../../domain/cell-references';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

type ToggleableStyle = 'bold' | 'italic' | 'underline';

export class WorkbookCellCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  toggleStyle(property: ToggleableStyle): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    this.context.transact(`Changed ${property} formatting`, (workbook) => {
      const sheet = this.context.findSheet(workbook);
      const nextValue = !this.context.cellStyle(this.context.activeCell())[property];
      this.context.forEachSelected((reference) => {
        mutableCell(sheet, reference).style[property] = nextValue;
      });
    });
  }

  setNumberFormat(format: NumberFormat): void {
    this.updateSelectedCellStyle('numberFormat', format, `Applied ${format} format`);
  }

  setColor(property: 'color' | 'background', value: string): void {
    this.updateSelectedCellStyle(property, value, `Changed cell ${property}`);
  }

  setAlignment(value: CellAlignment): void {
    this.updateSelectedCellStyle('align', value, 'Changed cell alignment');
  }

  setBorder(value: CellBorder): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    const bounds = this.context.selectionBounds();
    if (!bounds) {
      return;
    }
    this.context.transact(`Applied ${value} borders`, (workbook) => {
      const sheet = this.context.findSheet(workbook);
      this.context.forEachSelected((reference) => {
        const coordinate = parseCellReference(reference);
        if (!coordinate) {
          return;
        }
        const cell = mutableCell(sheet, reference);
        cell.style.border = value;
        if (value === 'outer') {
          cell.style.borderEdges = {
            top: coordinate.row === bounds.minRow,
            right: coordinate.column === bounds.maxColumn,
            bottom: coordinate.row === bounds.maxRow,
            left: coordinate.column === bounds.minColumn,
          };
        } else {
          delete cell.style.borderEdges;
        }
      });
    });
  }

  setWrap(value: boolean): void {
    this.updateSelectedCellStyle(
      'wrap',
      value,
      value ? 'Wrapped cell text' : 'Unwrapped cell text',
    );
  }

  setValidationList(values: readonly string[]): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
    if (!normalized.length) {
      this.context.setValidationError('Enter at least one allowed value.');
      return;
    }
    this.context.setValidationError(null);
    this.context.transact('Added data validation', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      this.context.forEachSelected((reference) => {
        const cell = mutableCell(sheet, reference);
        cell.style.validation = { type: 'list', values: normalized };
      });
    });
  }

  clearValidation(): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    this.context.transact('Removed data validation', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      this.context.forEachSelected((reference) => {
        const cell = sheet.cells[reference];
        if (cell) {
          const style = { ...cell.style };
          delete style.validation;
          cell.style = style;
        }
      });
    });
  }

  clearSelection(): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    this.context.transact('Cleared cells', (workbook) => {
      const sheet = this.context.findSheet(workbook);
      this.context.forEachSelected((reference) => {
        const cell = sheet.cells[reference];
        if (cell) {
          cell.input = '';
        }
      });
    });
  }

  hasBorder(reference: CellReference, edge: 'top' | 'right' | 'bottom' | 'left'): boolean {
    const style = this.context.cellStyle(reference);
    if (style.border === 'all') {
      return true;
    }
    return style.border === 'outer' && style.borderEdges?.[edge] === true;
  }

  isCellFrozen(reference: CellReference): boolean {
    const sheet = this.context.activeSheet();
    const coordinate = parseCellReference(reference);
    return Boolean(
      sheet &&
      coordinate &&
      (coordinate.row < (sheet.frozenRows ?? 0) || coordinate.column < (sheet.frozenColumns ?? 0)),
    );
  }

  private updateSelectedCellStyle<K extends keyof CellStyle>(
    property: K,
    value: CellStyle[K],
    description: string,
  ): void {
    if (!this.context.canMutateSelection()) {
      return;
    }
    this.context.transact(description, (workbook) => {
      const sheet = this.context.findSheet(workbook);
      this.context.forEachSelected((reference) => {
        mutableCell(sheet, reference).style[property] = value;
      });
    });
  }
}
