import type { WorkbookChart } from '../../../core/models/workbook.model';
import type { ChartData } from '../../../domain/chart-data';

const CHART_COLORS = ['#3975e8', '#e58a36', '#35a47b', '#a16bd1', '#df5e73', '#41a9b8'];

export interface ChartLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChartRenderPoint {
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

export interface ChartRenderSeries {
  name: string;
  color: string;
  path: string;
  points: ChartRenderPoint[];
}

export interface ChartLegendItem {
  label: string;
  color: string;
  value: string;
}

export interface ChartCategoryLabel {
  label: string;
  x: number;
}

export interface PieSlice {
  path: string;
  color: string;
  label: string;
  percentage: string;
  value: number;
  x: number;
  y: number;
}

export interface ChartView {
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

export function createChartView(
  chart: WorkbookChart,
  data: ChartData,
  layout: ChartLayout,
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
