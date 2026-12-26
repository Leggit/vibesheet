import { signal } from '@angular/core';
import { WorkbookStore } from '../../core/state/workbook-store';

interface ResizePreview {
  axis: 'row' | 'column';
  index: number;
  start: number;
  size: number;
}

export class GridResizeController {
  readonly preview = signal<ResizePreview | null>(null);

  constructor(private readonly store: WorkbookStore) {}

  startResize(event: PointerEvent, axis: 'row' | 'column', index: number): void {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    target.setPointerCapture(event.pointerId);
    const size = axis === 'row' ? this.store.rowHeight(index) : this.store.columnWidth(index);
    this.preview.set({
      axis,
      index,
      start: axis === 'row' ? event.clientY : event.clientX,
      size,
    });
  }

  moveResize(event: PointerEvent): void {
    const preview = this.preview();
    if (!preview) {
      return;
    }
    const position = preview.axis === 'row' ? event.clientY : event.clientX;
    const minimum = preview.axis === 'row' ? 20 : 48;
    const maximum = preview.axis === 'row' ? 120 : 500;
    this.preview.set({
      ...preview,
      size: Math.max(minimum, Math.min(maximum, preview.size + position - preview.start)),
      start: position,
    });
  }

  finishResize(): void {
    const preview = this.preview();
    if (!preview) {
      return;
    }
    if (preview.axis === 'row') {
      this.store.setRowHeight(preview.index, preview.size);
    } else {
      this.store.setColumnWidth(preview.index, preview.size);
    }
    this.preview.set(null);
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
}
