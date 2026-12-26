import type { ChartType, WorkbookChart } from '../models/workbook.model';
import { parseChartRange } from '../../domain/chart-data';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

export type ChartUpdateOptions = Partial<
  Pick<
    WorkbookChart,
    | 'title'
    | 'type'
    | 'range'
    | 'x'
    | 'y'
    | 'width'
    | 'height'
    | 'sort'
    | 'showLegend'
    | 'showLabels'
  >
>;

export class WorkbookChartCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  addChart(
    range = this.context.selectedRangeText(),
    type: ChartType = 'bar',
    title = 'Chart',
  ): boolean {
    const sheet = this.context.activeSheet();
    const parsedRange = sheet && parseChartRange(sheet, range);
    if (!sheet || !parsedRange) {
      this.context.setValidationError('Choose a valid range containing at least two cells.');
      return false;
    }
    this.context.setValidationError(null);
    this.context.transact('Inserted chart', (workbook) => {
      const chart: WorkbookChart = {
        id: crypto.randomUUID(),
        sheetId: sheet.id,
        title: title.trim() || 'Chart',
        type,
        range: parsedRange.normalized,
        position: 'top-right',
        sort: 'none',
        showLegend: true,
        showLabels: false,
      };
      workbook.charts = [...(workbook.charts ?? []), chart];
    });
    return true;
  }

  updateChart(chartId: string, options: ChartUpdateOptions): boolean {
    const workbook = this.context.workbook();
    const existing = workbook?.charts?.find((candidate) => candidate.id === chartId);
    if (!workbook || !existing) {
      return false;
    }
    if (options.range !== undefined) {
      const sheet = workbook.sheets.find((candidate) => candidate.id === existing.sheetId);
      const parsedRange = sheet && parseChartRange(sheet, options.range);
      if (!parsedRange) {
        this.context.setValidationError('Choose a valid range containing at least two cells.');
        return false;
      }
      options = { ...options, range: parsedRange.normalized };
    }

    this.context.setValidationError(null);
    this.context.transact('Edited chart', (workbook) => {
      const chart = workbook.charts?.find((candidate) => candidate.id === chartId);
      if (!chart) {
        return;
      }
      if (options.title !== undefined) {
        chart.title = options.title.trim() || 'Chart';
      }
      if (options.type !== undefined) {
        chart.type = options.type;
      }
      if (options.range !== undefined) {
        chart.range = options.range;
      }
      if (options.x !== undefined) {
        chart.x = Math.max(0, Math.round(options.x));
      }
      if (options.y !== undefined) {
        chart.y = Math.max(0, Math.round(options.y));
      }
      if (options.width !== undefined) {
        chart.width = Math.max(300, Math.min(900, Math.round(options.width)));
      }
      if (options.height !== undefined) {
        chart.height = Math.max(220, Math.min(700, Math.round(options.height)));
      }
      if (options.sort !== undefined) {
        chart.sort = options.sort;
      }
      if (options.showLegend !== undefined) {
        chart.showLegend = options.showLegend;
      }
      if (options.showLabels !== undefined) {
        chart.showLabels = options.showLabels;
      }
    });
    return true;
  }

  removeChart(chartId: string): void {
    this.context.transact('Removed chart', (workbook) => {
      workbook.charts = (workbook.charts ?? []).filter((chart) => chart.id !== chartId);
    });
  }
}
