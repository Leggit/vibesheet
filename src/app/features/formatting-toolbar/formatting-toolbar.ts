import { Component, computed, inject, signal } from '@angular/core';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';
import {
  columnLabel,
  MAX_COLUMN_COUNT,
  MAX_ROW_COUNT,
  parseCellReference,
} from '../../domain/cell-references';

@Component({
  selector: 'ns-formatting-toolbar',
  templateUrl: './formatting-toolbar.html',
  styleUrl: './formatting-toolbar.css',
})
export class FormattingToolbar {
  readonly store = inject(WorkbookStore);
  readonly feedback = inject(FeedbackService);
  readonly selectedColumn = signal(0);
  readonly filterValue = signal('');
  readonly validationValues = signal('');
  readonly chartDialogOpen = signal(false);
  readonly chartTitle = signal('Chart');
  readonly chartRange = signal(this.store.selectedRangeText());
  readonly chartType = signal<'bar' | 'line' | 'pie'>('bar');
  readonly maxRows = MAX_ROW_COUNT;
  readonly maxColumns = MAX_COLUMN_COUNT;
  readonly columns = computed(() =>
    Array.from({ length: this.store.columnCount() }, (_, index) => ({
      index,
      label: columnLabel(index),
    })),
  );
  readonly filterOptions = computed(() => this.store.filterOptions(this.selectedColumn()));

  toggleStyle(style: 'bold' | 'italic' | 'underline'): void {
    this.store.toggleStyle(style);
  }

  setColor(event: Event, property: 'color' | 'background'): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.setColor(property, event.target.value);
    }
  }

  setAlignment(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const alignment = event.target.value;
      if (alignment === 'flex-start' || alignment === 'center' || alignment === 'flex-end') {
        this.store.setAlignment(alignment);
      }
    }
  }

  setBorder(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const border = event.target.value;
      if (border === 'none' || border === 'all' || border === 'outer') {
        this.store.setBorder(border);
      }
    }
  }

  toggleWrap(): void {
    this.store.setWrap(!this.store.cellStyle(this.store.activeCell()).wrap);
  }

  selectColumn(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    const column = Number(event.target.value);
    this.selectedColumn.set(column);
    this.filterValue.set(this.store.getFilter(column));
  }

  changeFilter(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }
    const value = event.target.value;
    this.filterValue.set(value);
    this.store.setFilter(this.selectedColumn(), value);
  }

  toggleFilter(): void {
    this.store.setFilterEnabled(!this.store.filterEnabled());
  }

  sort(direction: 'ascending' | 'descending'): void {
    this.store.sortByColumn(this.selectedColumn(), direction);
  }

  toggleFrozenRows(): void {
    const current = this.store.activeSheet()?.frozenRows ?? 0;
    const selected = parseCellReference(this.store.activeCell());
    this.store.setFrozenRows(current ? 0 : (selected?.row ?? 0) + 1);
  }

  toggleFrozenColumns(): void {
    const current = this.store.activeSheet()?.frozenColumns ?? 0;
    const selected = parseCellReference(this.store.activeCell());
    this.store.setFrozenColumns(current ? 0 : (selected?.column ?? 0) + 1);
  }

  applyValidation(): void {
    this.store.setValidationList(this.validationValues().split(','));
  }

  clearValidation(): void {
    this.store.clearValidation();
  }

  openChartDialog(): void {
    this.chartRange.set(this.store.selectedRangeText());
    this.chartDialogOpen.set(true);
  }

  closeChartDialog(): void {
    this.chartDialogOpen.set(false);
  }

  insertChart(): void {
    if (this.store.addChart(this.chartRange(), this.chartType(), this.chartTitle())) {
      this.feedback.notify('Chart inserted.');
      this.closeChartDialog();
    } else {
      this.feedback.notify('Choose a valid chart data range.');
    }
  }

  updateChartTitle(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.chartTitle.set(event.target.value);
    }
  }

  updateChartRange(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.chartRange.set(event.target.value);
    }
  }

  updateChartType(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const value = event.target.value;
      if (value === 'bar' || value === 'line' || value === 'pie') {
        this.chartType.set(value);
      }
    }
  }

  updateValidationValues(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.validationValues.set(event.target.value);
    }
  }
}
