import { describe, expect, it } from 'vitest';
import type { WorkbookChart } from '../../../core/models/workbook.model';
import { createChartView } from './chart-view';

const chart: WorkbookChart = {
  id: 'chart-1',
  sheetId: 'sheet-1',
  title: 'Net income',
  type: 'line',
  range: 'A1:B4',
};

describe('createChartView', () => {
  it('starts a new line segment after a missing value', () => {
    const view = createChartView(
      chart,
      {
        categories: ['Jan', 'Feb', 'Mar'],
        series: [{ name: 'Net income', values: [10, null, 20] }],
      },
      { x: 10, y: 20, width: 340, height: 270 },
    );

    expect(view.series[0]?.path.match(/M/g)).toHaveLength(2);
    expect(view.series[0]?.points[1]?.value).toBeNull();
    expect(view).toMatchObject({ x: 10, y: 20, width: 340, height: 270, hasData: true });
  });

  it('omits pie slices when the first series has no positive values', () => {
    const view = createChartView(
      { ...chart, type: 'pie' },
      {
        categories: ['Refunds', 'Adjustments'],
        series: [{ name: 'Amount', values: [-5, 0] }],
      },
      { x: 0, y: 0, width: 340, height: 270 },
    );

    expect(view.pieSlices).toEqual([]);
    expect(view.hasPieData).toBe(false);
    expect(view.legend).toEqual([]);
  });
});
