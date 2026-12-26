import { Component, computed, HostListener, inject, input, signal } from '@angular/core';
import type { WorkbookChart } from '../../../core/models/workbook.model';
import { WorkbookStore } from '../../../core/state/workbook-store';
import {
  parseChartRange,
  readChartData,
  sortChartData,
  type ChartData,
} from '../../../domain/chart-data';
import { createChartView } from './chart-view';
import { ChartSettingsDialog } from './chart-settings-dialog';

interface ChartInteraction {
  mode: 'move' | 'resize';
  pointerX: number;
  pointerY: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

@Component({
  selector: 'ns-chart-card',
  imports: [ChartSettingsDialog],
  templateUrl: './chart-card.html',
  styleUrl: './chart-card.css',
})
export class ChartCard {
  readonly chart = input.required<WorkbookChart>();
  readonly chartIndex = input.required<number>();
  readonly containerWidth = input.required<number>();
  readonly store = inject(WorkbookStore);
  readonly interaction = signal<ChartInteraction | null>(null);
  readonly editing = signal(false);
  readonly view = computed(() => {
    const chart = this.chart();
    const sheet = this.store.activeSheet();
    const range = sheet && parseChartRange(sheet, chart.range);
    const data: ChartData =
      range && sheet ? readChartData(sheet, range) : { categories: [], series: [] };
    const width = chart.width ?? 340;
    const height = chart.height ?? 270;
    const interaction = this.interaction();
    const layout =
      interaction ??
      ({
        x: chart.x ?? Math.max(24, this.containerWidth() - width - 24),
        y: chart.y ?? 52 + this.chartIndex() * (height + 12),
        width,
        height,
      } satisfies Pick<ChartInteraction, 'x' | 'y' | 'width' | 'height'>);

    return createChartView(chart, sortChartData(data, chart.sort ?? 'none'), layout);
  });

  editChart(): void {
    this.editing.set(true);
  }

  closeEditor(): void {
    this.editing.set(false);
  }

  removeChart(): void {
    this.store.removeChart(this.chart().id);
  }

  beginInteraction(event: PointerEvent, mode: ChartInteraction['mode']): void {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const view = this.view();
    this.interaction.set({
      mode,
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: view.x,
      y: view.y,
      width: view.width,
      height: view.height,
    });
  }

  @HostListener('document:pointermove', ['$event'])
  moveChart(event: PointerEvent): void {
    const interaction = this.interaction();
    if (!interaction) {
      return;
    }
    const deltaX = event.clientX - interaction.pointerX;
    const deltaY = event.clientY - interaction.pointerY;
    this.interaction.set(
      interaction.mode === 'move'
        ? {
            ...interaction,
            x: Math.max(0, interaction.x + deltaX),
            y: Math.max(0, interaction.y + deltaY),
            pointerX: event.clientX,
            pointerY: event.clientY,
          }
        : {
            ...interaction,
            width: Math.max(300, Math.min(900, interaction.width + deltaX)),
            height: Math.max(220, Math.min(700, interaction.height + deltaY)),
            pointerX: event.clientX,
            pointerY: event.clientY,
          },
    );
  }

  @HostListener('document:pointerup')
  finishInteraction(): void {
    const interaction = this.interaction();
    if (!interaction) {
      return;
    }
    this.store.updateChart(this.chart().id, {
      x: interaction.x,
      y: interaction.y,
      width: interaction.width,
      height: interaction.height,
    });
    this.interaction.set(null);
  }

  resizeWithKeyboard(event: KeyboardEvent): void {
    const view = this.view();
    const horizontal = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0;
    const vertical = event.key === 'ArrowDown' ? 16 : event.key === 'ArrowUp' ? -16 : 0;
    if (!horizontal && !vertical) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.store.updateChart(this.chart().id, {
      width: view.width + horizontal,
      height: view.height + vertical,
    });
  }

  @HostListener('window:keydown', ['$event'])
  closeEditorOnEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.editing()) {
      this.closeEditor();
    }
  }
}
