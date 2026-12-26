import { Component, computed, HostListener, inject, input, signal } from '@angular/core';
import type { ChartSortOrder, ChartType, WorkbookChart } from '../../../core/models/workbook.model';
import { FeedbackService } from '../../../core/services/feedback.service';
import { WorkbookStore } from '../../../core/state/workbook-store';
import {
  parseChartRange,
  readChartData,
  sortChartData,
  type ChartData,
} from '../../../domain/chart-data';

const CHART_COLORS = ['#3975e8', '#e58a36', '#35a47b', '#a16bd1', '#df5e73', '#41a9b8'];

interface ChartInteraction {
  mode: 'move' | 'resize';
  pointerX: number;
  pointerY: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ChartRenderPoint {
  x: number;
  y: number;
  category: string;
  value: number | null;
  barX: number;
  barY: number;
  barWidth: number;
  barHeight: number;
  label: string;
}

interface ChartRenderSeries {
  name: string;
  color: string;
  path: string;
  points: ChartRenderPoint[];
}

interface ChartLegendItem {
  label: string;
  color: string;
  value: string;
}

interface ChartCategoryLabel {
  label: string;
  x: number;
}

interface PieSlice {
  path: string;
  color: string;
  label: string;
  percentage: string;
  value: number;
  x: number;
  y: number;
}

interface ChartView {
  chart: WorkbookChart;
  x: number;
  y: number;
  width: number;
  height: number;
  categories: ChartCategoryLabel[];
  series: ChartRenderSeries[];
  ticks: { y: number; label: string }[];
  legend: ChartLegendItem[];
  pieSlices: PieSlice[];
  hasData: boolean;
  hasPieData: boolean;
}

@Component({
  selector: 'ns-chart-card',
  templateUrl: './chart-card.html',
  styleUrl: './chart-card.css',
})
export class ChartCard {
  readonly chart = input.required<WorkbookChart>();
  readonly chartIndex = input.required<number>();
  readonly containerWidth = input.required<number>();
  readonly store = inject(WorkbookStore);
  private readonly feedback = inject(FeedbackService);
  readonly interaction = signal<ChartInteraction | null>(null);
  readonly editing = signal(false);
  readonly editTitle = signal('');
  readonly editRange = signal('');
  readonly editType = signal<ChartType>('bar');
  readonly editSort = signal<ChartSortOrder>('none');
  readonly editLegend = signal(true);
  readonly editLabels = signal(false);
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
    const chart = this.chart();
    this.editTitle.set(chart.title);
    this.editRange.set(chart.range);
    this.editType.set(chart.type);
    this.editSort.set(chart.sort ?? 'none');
    this.editLegend.set(chart.showLegend !== false);
    this.editLabels.set(chart.showLabels === true);
    this.editing.set(true);
  }

  closeEditor(): void {
    this.editing.set(false);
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
      this.closeEditor();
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

function createChartView(
  chart: WorkbookChart,
  data: ChartData,
  layout: Pick<ChartInteraction, 'x' | 'y' | 'width' | 'height'>,
): ChartView {
  const plot = { left: 58, right: 582, top: 18, bottom: 208 };
  const values = data.series.flatMap((series) =>
    series.values.filter((value): value is number => value !== null),
  );
  const hasData = values.length > 0;
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(0, ...values);
  const scaleMinimum = minimum === maximum ? 0 : minimum;
  const scaleMaximum = minimum === maximum ? 1 : maximum;
  const yForValue = (value: number): number =>
    plot.top + ((scaleMaximum - value) / (scaleMaximum - scaleMinimum)) * (plot.bottom - plot.top);
  const zeroY = yForValue(0);
  const categoryCount = data.categories.length;
  const categoryX = (index: number): number =>
    plot.left + ((index + 0.5) / Math.max(1, categoryCount)) * (plot.right - plot.left);
  const groupWidth = Math.min(48, ((plot.right - plot.left) / Math.max(1, categoryCount)) * 0.72);
  const barWidth = groupWidth / Math.max(1, data.series.length);
  const series = data.series.map((item, seriesIndex) => {
    const points = item.values.map((value, index) => {
      const x = categoryX(index);
      const y = value === null ? zeroY : yForValue(value);
      const height = value === null ? 0 : Math.abs(zeroY - y);
      return {
        x,
        y,
        category: data.categories[index] ?? '',
        value,
        barX: x - groupWidth / 2 + seriesIndex * barWidth,
        barY: Math.min(y, zeroY),
        barWidth: Math.max(1, barWidth - 2),
        barHeight: height,
        label: value === null ? '' : formatChartNumber(value),
      };
    });
    let path = '';
    let connected = false;
    for (const point of points) {
      if (point.value === null) {
        connected = false;
        continue;
      }
      path += `${connected ? 'L' : 'M'}${point.x},${point.y} `;
      connected = true;
    }
    return {
      name: item.name,
      color: CHART_COLORS[seriesIndex % CHART_COLORS.length] ?? CHART_COLORS[0]!,
      path: path.trim(),
      points,
    };
  });
  const labelStep = Math.max(1, Math.ceil(categoryCount / 8));
  const categories = data.categories
    .map((label, index) => ({ label, index }))
    .filter((item, index, all) => item.index % labelStep === 0 || index === all.length - 1)
    .map((item) => ({ label: item.label, x: categoryX(item.index) }));
  const ticks = Array.from({ length: 5 }, (_, index) => {
    const value = scaleMaximum - ((scaleMaximum - scaleMinimum) * index) / 4;
    return { y: yForValue(value), label: formatChartNumber(value) };
  });
  const firstSeries = data.series[0];
  const pieValues = firstSeries?.values.map((value) => Math.max(0, value ?? 0)) ?? [];
  const pieTotal = pieValues.reduce((total, value) => total + value, 0);
  let angle = -Math.PI / 2;
  const pieSlices =
    pieTotal > 0
      ? pieValues.flatMap((value, index) => {
          if (value <= 0) {
            return [];
          }
          const nextAngle = angle + (value / pieTotal) * Math.PI * 2;
          const percentage = (value / pieTotal) * 100;
          const middleAngle = (angle + nextAngle) / 2;
          const slice = {
            path: piePath(300, 132, 96, angle, nextAngle),
            color: CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0]!,
            label: data.categories[index] ?? '',
            percentage: `${percentage.toFixed(0)}%`,
            value,
            x: 300 + Math.cos(middleAngle) * 62,
            y: 132 + Math.sin(middleAngle) * 62,
          };
          angle = nextAngle;
          return [slice];
        })
      : [];
  const legend: ChartLegendItem[] =
    chart.type === 'pie'
      ? pieSlices.map((slice) => ({
          label: slice.label,
          color: slice.color,
          value: formatChartNumber(slice.value),
        }))
      : series.map((item) => ({
          label: item.name,
          color: item.color,
          value: '',
        }));

  return {
    chart,
    ...layout,
    categories,
    series,
    ticks,
    legend,
    pieSlices,
    hasData,
    hasPieData: pieTotal > 0,
  };
}

function piePath(
  centerX: number,
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
): string {
  const pointAt = (angle: number): [number, number] => [
    centerX + Math.cos(angle) * radius,
    centerY + Math.sin(angle) * radius,
  ];
  const start = pointAt(startAngle);
  if (endAngle - startAngle >= Math.PI * 2 - 0.001) {
    const opposite = pointAt(startAngle + Math.PI);
    return `M${centerX},${centerY} L${start[0]},${start[1]} A${radius},${radius} 0 1 1 ${opposite[0]},${opposite[1]} A${radius},${radius} 0 1 1 ${start[0]},${start[1]} Z`;
  }
  const end = pointAt(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M${centerX},${centerY} L${start[0]},${start[1]} A${radius},${radius} 0 ${largeArc} 1 ${end[0]},${end[1]} Z`;
}

function formatChartNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}
