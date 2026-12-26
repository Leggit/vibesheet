import {
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Component } from '@angular/core';
import { WorkbookStore } from '../../core/state/workbook-store';
import { columnLabel, createCellReference, parseCellReference } from '../../domain/cell-references';
import { ChartCard } from './components/chart-card';

const ROW_HEIGHT = 27;
const VIRTUAL_BUFFER = 8;

interface ResizePreview {
  axis: 'row' | 'column';
  index: number;
  start: number;
  size: number;
}

@Component({
  selector: 'ns-sheet-grid',
  imports: [ChartCard],
  templateUrl: './sheet-grid.html',
  styleUrl: './sheet-grid.css',
})
export class SheetGrid {
  readonly store = inject(WorkbookStore);
  readonly columns = computed(() =>
    Array.from({ length: this.store.columnCount() }, (_, index) => ({
      index,
      label: columnLabel(index),
    })),
  );
  readonly dataRows = computed(() =>
    Array.from({ length: this.store.rowCount() }, (_, index) => index).filter(
      (row) => row === 0 || !this.store.filterEnabled() || this.store.isRowVisible(row),
    ),
  );
  readonly rowOffsets = computed(() => {
    const offsets: number[] = [];
    let top = ROW_HEIGHT;
    for (const row of this.dataRows()) {
      offsets.push(top);
      top += this.store.rowHeight(row);
    }
    offsets.push(top);
    return offsets;
  });
  private readonly rowIndexByNumber = computed(
    () => new Map(this.dataRows().map((row, index) => [row, index])),
  );
  readonly gridHeight = computed(() => this.rowOffsets().at(-1) ?? ROW_HEIGHT);
  readonly gridTemplateRows = computed(
    () =>
      `${ROW_HEIGHT}px ${this.dataRows()
        .map((row) => `${this.store.rowHeight(row)}px`)
        .join(' ')}`,
  );
  readonly gridTemplateColumns = computed(
    () =>
      `46px ${this.columns()
        .map((column) => `${this.columnWidth(column.index)}px`)
        .join(' ')}`,
  );
  readonly virtualRange = signal({ start: 0, end: 40 });
  readonly visibleRows = computed(() =>
    this.dataRows().slice(this.virtualRange().start, this.virtualRange().end),
  );
  readonly resizePreview = signal<ResizePreview | null>(null);
  readonly chartLayoutVersion = signal(0);
  private readonly scrollHost = viewChild<ElementRef<HTMLDivElement>>('sheetScroll');
  private readonly cellEditor = viewChild<ElementRef<HTMLInputElement>>('cellEditor');
  private focusedEditReference: string | null = null;
  private isRangeSelecting = false;
  private suppressNextClick = false;
  readonly chartAreaWidth = computed(() => {
    this.chartLayoutVersion();
    return this.scrollHost()?.nativeElement.clientWidth ?? 900;
  });

  constructor() {
    effect(() => {
      const editReference = this.store.editDraft()?.reference ?? null;
      const editSource = this.store.editSource();
      const editor = this.cellEditor()?.nativeElement;
      if (!editReference) {
        this.focusedEditReference = null;
      } else if (editSource === 'grid' && editor && editReference !== this.focusedEditReference) {
        editor.focus();
        if (this.store.editDraft()?.value.length === 1) {
          editor.setSelectionRange(1, 1);
        } else {
          editor.select();
        }
        this.focusedEditReference = editReference;
      }
    });

    effect(() => {
      const coordinate = parseCellReference(this.store.activeCell());
      const host = this.scrollHost()?.nativeElement;
      if (!coordinate || !host) {
        return;
      }

      const visibleIndex = this.dataRows().indexOf(coordinate.row);
      if (visibleIndex < 0) {
        return;
      }
      const cellTop = this.rowOffsets()[visibleIndex] ?? ROW_HEIGHT;
      const visibleTop = host.scrollTop + ROW_HEIGHT;
      const visibleBottom = host.scrollTop + host.clientHeight;
      if (cellTop < visibleTop || cellTop + this.store.rowHeight(coordinate.row) > visibleBottom) {
        host.scrollTop = Math.max(0, cellTop - ROW_HEIGHT * 2);
      }
    });
  }

  updateVirtualWindow(event: Event): void {
    if (!(event.currentTarget instanceof HTMLDivElement)) {
      return;
    }

    const viewport = event.currentTarget;
    const offsets = this.rowOffsets();
    let low = 0;
    let high = offsets.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((offsets[middle] ?? 0) < viewport.scrollTop) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }

    const firstVisibleRow = low;
    let lastVisibleRow = firstVisibleRow;
    const viewportBottom = viewport.scrollTop + viewport.clientHeight;
    while (lastVisibleRow < offsets.length - 1 && (offsets[lastVisibleRow] ?? 0) < viewportBottom) {
      lastVisibleRow += 1;
    }
    const start = Math.max(0, firstVisibleRow - VIRTUAL_BUFFER);
    const end = Math.min(this.dataRows().length, lastVisibleRow + VIRTUAL_BUFFER);
    const current = this.virtualRange();
    if (start !== current.start || end !== current.end) {
      this.virtualRange.set({ start, end });
    }
  }

  gridRow(row: number): number {
    return (this.rowIndexByNumber().get(row) ?? 0) + 2;
  }

  columnWidth(column: number): number {
    const preview = this.resizePreview();
    return preview?.axis === 'column' && preview.index === column
      ? preview.size
      : this.store.columnWidth(column);
  }

  rowHeight(row: number): number {
    const preview = this.resizePreview();
    return preview?.axis === 'row' && preview.index === row
      ? preview.size
      : this.store.rowHeight(row);
  }

  frozenColumnLeft(column: number): number {
    if (column >= (this.store.activeSheet()?.frozenColumns ?? 0)) {
      return 0;
    }
    let left = 46;
    for (let index = 0; index < column; index += 1) {
      left += this.columnWidth(index);
    }
    return left;
  }

  frozenRowTop(row: number): number {
    if (row >= (this.store.activeSheet()?.frozenRows ?? 0)) {
      return 0;
    }
    let top = ROW_HEIGHT;
    for (let index = 0; index < row; index += 1) {
      top += this.rowHeight(index);
    }
    return top;
  }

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

  @HostListener('document:mouseup')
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

  startResize(event: PointerEvent, axis: 'row' | 'column', index: number): void {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    target.setPointerCapture(event.pointerId);
    const size = axis === 'row' ? this.store.rowHeight(index) : this.store.columnWidth(index);
    this.resizePreview.set({
      axis,
      index,
      start: axis === 'row' ? event.clientY : event.clientX,
      size,
    });
  }

  moveResize(event: PointerEvent): void {
    const preview = this.resizePreview();
    if (!preview) {
      return;
    }
    const position = preview.axis === 'row' ? event.clientY : event.clientX;
    const minimum = preview.axis === 'row' ? 20 : 48;
    const maximum = preview.axis === 'row' ? 120 : 500;
    this.resizePreview.set({
      ...preview,
      size: Math.max(minimum, Math.min(maximum, preview.size + position - preview.start)),
      start: position,
    });
  }

  finishResize(): void {
    const preview = this.resizePreview();
    if (!preview) {
      return;
    }
    if (preview.axis === 'row') {
      this.store.setRowHeight(preview.index, preview.size);
    } else {
      this.store.setColumnWidth(preview.index, preview.size);
    }
    this.resizePreview.set(null);
  }

  resizeWithKeyboard(event: KeyboardEvent, axis: 'row' | 'column', index: number): void {
    const delta =
      axis === 'row'
        ? event.key === 'ArrowDown'
          ? 5
          : event.key === 'ArrowUp'
            ? -5
            : 0
        : event.key === 'ArrowRight'
          ? 5
          : event.key === 'ArrowLeft'
            ? -5
            : 0;
    if (delta) {
      event.preventDefault();
      event.stopPropagation();
      if (axis === 'row') {
        this.store.setRowHeight(index, this.store.rowHeight(index) + delta);
      } else {
        this.store.setColumnWidth(index, this.store.columnWidth(index) + delta);
      }
    }
  }

  handleGridKeydown(event: KeyboardEvent): void {
    const isEditing = Boolean(this.store.editDraft());
    if (isEditing) {
      if (
        event.target instanceof HTMLInputElement &&
        event.target.classList.contains('cell-editor')
      ) {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          this.store.commitEdit();
          if (!this.store.editDraft()) {
            this.store.moveSelection(1, 0);
            this.focusActiveCell();
          }
        } else if (event.key === 'Escape') {
          event.preventDefault();
          this.store.cancelEdit();
          this.focusActiveCell();
        } else if (event.key === 'Tab') {
          event.preventDefault();
          this.store.commitEdit();
          if (!this.store.editDraft()) {
            this.store.moveSelection(0, event.shiftKey ? -1 : 1);
            this.focusActiveCell();
          }
        }
      }
      return;
    }

    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.store.redo() : this.store.undo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.store.redo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      this.store.toggleStyle('bold');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      this.store.toggleStyle('italic');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      this.store.fillSelection('down');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      this.store.fillSelection('right');
      return;
    }

    const directions: Record<string, readonly [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Enter: [1, 0],
      Tab: [0, event.shiftKey ? -1 : 1],
    };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      this.store.moveSelection(
        direction[0],
        direction[1],
        event.shiftKey && event.key.startsWith('Arrow'),
      );
      this.focusActiveCell();
    } else if (event.key === 'F2' || event.key === 'Enter') {
      event.preventDefault();
      this.store.beginEdit();
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      this.store.clearSelection();
    } else if (event.key.length === 1 && !modifier && !event.altKey) {
      event.preventDefault();
      this.store.beginEdit(event.key);
    }
  }

  @HostListener('window:resize')
  updateChartLayout(): void {
    this.chartLayoutVersion.update((version) => version + 1);
  }

  private focusActiveCell(): void {
    const host = this.scrollHost()?.nativeElement;
    if (!host) {
      return;
    }
    const activeCell = host.querySelector<HTMLElement>(`[data-cell="${this.store.activeCell()}"]`);
    if (activeCell) {
      activeCell.focus({ preventScroll: true });
    } else {
      host.focus({ preventScroll: true });
    }
  }
}
