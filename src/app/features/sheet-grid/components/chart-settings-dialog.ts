import { Component, HostListener, inject, input, OnInit, output, signal } from '@angular/core';
import type { ChartSortOrder, ChartType, WorkbookChart } from '../../../core/models/workbook.model';
import { FeedbackService } from '../../../core/services/feedback.service';
import { WorkbookStore } from '../../../core/state/workbook-store';

@Component({
  selector: 'ns-chart-settings-dialog',
  templateUrl: './chart-settings-dialog.html',
  styleUrl: './chart-settings-dialog.css',
})
export class ChartSettingsDialog implements OnInit {
  readonly chart = input.required<WorkbookChart>();
  readonly closed = output<void>();
  private readonly store = inject(WorkbookStore);
  private readonly feedback = inject(FeedbackService);
  readonly editTitle = signal('');
  readonly editRange = signal('');
  readonly editType = signal<ChartType>('bar');
  readonly editSort = signal<ChartSortOrder>('none');
  readonly editLegend = signal(true);
  readonly editLabels = signal(false);

  ngOnInit(): void {
    const chart = this.chart();
    this.editTitle.set(chart.title);
    this.editRange.set(chart.range);
    this.editType.set(chart.type);
    this.editSort.set(chart.sort ?? 'none');
    this.editLegend.set(chart.showLegend !== false);
    this.editLabels.set(chart.showLabels === true);
  }

  close(): void {
    this.closed.emit();
  }

  saveSettings(): void {
    if (
      this.store.updateChart(this.chart().id, {
        title: this.editTitle(),
        range: this.editRange(),
        type: this.editType(),
        sort: this.editSort(),
        showLegend: this.editLegend(),
        showLabels: this.editLabels(),
      })
    ) {
      this.feedback.notify('Chart updated.');
      this.close();
    } else {
      this.feedback.notify(this.store.validationError() ?? 'The chart could not be updated.');
    }
  }

  updateText(event: Event, field: 'title' | 'range'): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    if (field === 'title') {
      this.editTitle.set(event.target.value);
    } else {
      this.editRange.set(event.target.value);
    }
  }

  updateType(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const type = event.target.value;
      if (type === 'bar' || type === 'line' || type === 'pie') {
        this.editType.set(type);
      }
    }
  }

  updateSort(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const sort = event.target.value;
      if (sort === 'none' || sort === 'ascending' || sort === 'descending') {
        this.editSort.set(sort);
      }
    }
  }

  updateToggle(event: Event, option: 'legend' | 'labels'): void {
    if (event.target instanceof HTMLInputElement) {
      if (option === 'legend') {
        this.editLegend.set(event.target.checked);
      } else {
        this.editLabels.set(event.target.checked);
      }
    }
  }

  @HostListener('window:keydown', ['$event'])
  closeOnEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.close();
    }
  }
}
