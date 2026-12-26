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
import { focusGridCell, GridKeyboard } from './grid-keyboard.directive';
import { GridResizeController } from './grid-resize-controller';
import { GridSelectionController } from './grid-selection-controller';

const ROW_HEIGHT = 27;
const VIRTUAL_BUFFER = 8;

@Component({
  selector: 'ns-sheet-grid',
  imports: [ChartCard, GridKeyboard],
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
  readonly resizing = new GridResizeController(this.store);
  readonly selection = new GridSelectionController(this.store, () => this.focusActiveCell());
  readonly chartLayoutVersion = signal(0);
  private readonly scrollHost = viewChild<ElementRef<HTMLDivElement>>('sheetScroll');
  private readonly cellEditor = viewChild<ElementRef<HTMLInputElement>>('cellEditor');
  private focusedEditReference: string | null = null;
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
    const preview = this.resizing.preview();
    return preview?.axis === 'column' && preview.index === column
      ? preview.size
      : this.store.columnWidth(column);
  }

  rowHeight(row: number): number {
    const preview = this.resizing.preview();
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

  @HostListener('document:mouseup')
  stopRangeSelection(): void {
    this.selection.stopRangeSelection();
  }

  @HostListener('window:resize')
  updateChartLayout(): void {
    this.chartLayoutVersion.update((version) => version + 1);
  }

  private focusActiveCell(): void {
    const host = this.scrollHost()?.nativeElement;
    if (host) {
      focusGridCell(host, this.store.activeCell());
    }
  }
}
