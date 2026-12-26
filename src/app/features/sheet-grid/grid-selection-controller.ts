import { WorkbookStore } from '../../core/state/workbook-store';
import { parseCellReference } from '../../domain/cell-references';

export class GridSelectionController {
  private isRangeSelecting = false;
  private suppressNextClick = false;

  constructor(
    private readonly store: WorkbookStore,
    private readonly focusActiveCell: () => void,
  ) {}

  selectCell(reference: string, event: MouseEvent): void {
    if (event.target instanceof HTMLInputElement || this.isRangeSelecting) {
      return;
    }
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      this.focusActiveCell();
      return;
    }
    if (this.store.editDraft()?.reference !== reference && !this.store.commitEdit()) {
      return;
    }
    if (event.shiftKey) {
      this.store.extendRange(reference);
    } else {
      this.store.selectCell(reference);
    }
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.focus({ preventScroll: true });
    }
  }

  startRangeSelection(reference: string, event: MouseEvent): void {
    if (
      event.target instanceof HTMLButtonElement ||
      event.target instanceof HTMLInputElement ||
      event.button !== 0
    ) {
      return;
    }
    this.suppressNextClick = false;
    if (!this.store.commitEdit()) {
      return;
    }
    this.isRangeSelecting = true;
    if (event.shiftKey) {
      this.store.extendRange(reference);
    } else {
      this.store.selectRange(reference, reference);
    }
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.focus({ preventScroll: true });
    }
  }

  extendRangeSelection(reference: string): void {
    if (this.isRangeSelecting) {
      this.store.extendRange(reference);
    }
  }

  stopRangeSelection(): void {
    if (!this.isRangeSelecting) {
      return;
    }
    this.isRangeSelecting = false;
    this.suppressNextClick = true;
  }

  beginCellEdit(reference: string): void {
    this.store.selectCell(reference);
    this.store.beginEdit();
  }

  updateDraft(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.updateEditDraft(event.target.value);
    }
  }

  commitCellEdit(event: FocusEvent): void {
    this.store.commitEdit();
    if (this.store.editDraft() && event.target instanceof HTMLInputElement) {
      requestAnimationFrame(() => event.target instanceof HTMLInputElement && event.target.focus());
    }
  }

  handleCopy(event: ClipboardEvent, cut: boolean): void {
    const clipboard = event.clipboardData;
    if (!clipboard) {
      return;
    }
    const values = this.store.selectionValues();
    if (!values.length) {
      return;
    }
    clipboard.setData('text/plain', values.map((row) => row.join('\t')).join('\n'));
    clipboard.setData('application/x-northstar-origin', this.store.selectionOrigin());
    event.preventDefault();
    if (cut) {
      this.store.clearSelection();
    }
  }

  handlePaste(event: ClipboardEvent): void {
    const clipboard = event.clipboardData;
    if (!clipboard || !Array.from(clipboard.types).includes('text/plain')) {
      return;
    }
    event.preventDefault();
    const value = clipboard.getData('text/plain');
    const sourceOrigin = clipboard.getData('application/x-northstar-origin');
    const validSource = sourceOrigin && parseCellReference(sourceOrigin) ? sourceOrigin : undefined;
    this.store.pasteText(value, validSource);
  }
}
