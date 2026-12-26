import type { CellReference, CellStyle } from '../models/cell.model';
import type { Sheet, Workbook } from '../models/workbook.model';

export interface SelectionBounds {
  minRow: number;
  maxRow: number;
  minColumn: number;
  maxColumn: number;
}

export interface WorkbookStoreCommandContext {
  workbook(): Workbook | null;
  activeSheetId(): string;
  activeSheet(): Sheet | null;
  activeCell(): CellReference;
  selectedRangeText(): string;
  setValidationError(message: string | null): void;
  transact(description: string, mutate: (workbook: Workbook) => void): void;
  findSheet(workbook: Workbook): Sheet;
  cellStyle(reference: CellReference): CellStyle;
  displayCell(reference: CellReference): string;
  selectionBounds(): SelectionBounds | null;
  forEachSelected(action: (reference: CellReference) => void): void;
  canMutateSelection(): boolean;
  isValidCellInput(reference: CellReference, value: string): boolean;
  rowCount(): number;
  columnCount(): number;
  setActiveCell(reference: CellReference): void;
  clearRangeAnchor(): void;
  ensureActiveSelectionVisible(): void;
  restoreWorkbookBackup(workbook: Workbook): void;
}
