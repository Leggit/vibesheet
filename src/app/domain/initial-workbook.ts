import type { SpreadsheetCell, CellStyle } from '../core/models/cell.model';
import type { Sheet, Workbook } from '../core/models/workbook.model';
import { columnLabel } from './cell-references';

export function createInitialWorkbook(): Workbook {
  const cells: Record<string, SpreadsheetCell> = {};
  const put = (reference: string, input: string, style: CellStyle = {}): void => {
    cells[reference] = { input, style };
  };

  const headers = ['', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'TOTAL', 'NOTES'];
  headers.forEach((value, column) => {
    put(`${columnLabel(column)}1`, value, { kind: 'header' });
  });

  const rows = [
    ['REVENUE', '', '', '', '', '', ''],
    ['Product sales', '184500', '212800', '238400', '276300', '=SUM(B3:E3)', 'New annual plans'],
    ['Services', '62400', '71800', '69200', '84500', '=SUM(B4:E4)', 'Enterprise'],
    ['Other income', '4100', '5200', '3800', '6300', '=SUM(B5:E5)', ''],
    [
      'Total revenue',
      '=SUM(B3:B5)',
      '=SUM(C3:C5)',
      '=SUM(D3:D5)',
      '=SUM(E3:E5)',
      '=SUM(B6:E6)',
      '',
    ],
    ['', '', '', '', '', '', ''],
    ['OPERATING EXPENSES', '', '', '', '', '', ''],
    ['People & payroll', '98500', '104200', '111300', '118600', '=SUM(B9:E9)', 'Hiring plan +2'],
    ['Marketing', '24800', '27600', '31400', '35800', '=SUM(B10:E10)', 'Campaign launch'],
    ['Software & tools', '8700', '9100', '9600', '10200', '=SUM(B11:E11)', ''],
    ['Travel & events', '4900', '7500', '3600', '11200', '=SUM(B12:E12)', 'Annual summit'],
    [
      'Total expenses',
      '=SUM(B9:B12)',
      '=SUM(C9:C12)',
      '=SUM(D9:D12)',
      '=SUM(E9:E12)',
      '=SUM(B13:E13)',
      '',
    ],
    ['', '', '', '', '', '', ''],
    ['NET INCOME', '=B6-B13', '=C6-C13', '=D6-D13', '=E6-E13', '=SUM(B15:E15)', ''],
    ['Margin', '=B15/B6', '=C15/C6', '=D15/D6', '=E15/E6', '=F15/F6', ''],
  ];

  rows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    row.forEach((value, column) => {
      const isSection = rowIndex === 0 || rowIndex === 6;
      const isTotal = rowIndex === 4 || rowIndex === 11;
      const isNet = rowIndex === 13 || rowIndex === 14;
      const style: CellStyle = isSection
        ? { kind: 'section' }
        : isTotal
          ? { kind: 'total' }
          : isNet
            ? { kind: 'net' }
            : {};

      if (rowIndex === 14 && column > 0 && column < 6) {
        put(`${columnLabel(column)}${rowNumber}`, value, { ...style, numberFormat: 'percent' });
      } else if (value !== '' || (isSection && column === 0) || isTotal || isNet) {
        put(`${columnLabel(column)}${rowNumber}`, value, style);
      }
    });
  });

  const sheet: Sheet = {
    id: 'sheet-1',
    name: 'Budget overview',
    cells,
    rowCount: 10_000,
    columnCount: 18,
  };

  return {
    schemaVersion: 1,
    id: 'northstar-workbook',
    title: 'Project budget',
    activeSheetId: sheet.id,
    sheets: [sheet],
    activity: [],
    owner: { id: 'local-owner', name: 'Alex Morgan', email: 'alex@northstar.local' },
    identity: { id: 'local-owner', name: 'Alex Morgan', email: 'alex@northstar.local' },
    shares: [
      { email: 'jamie@northstar.local', role: 'editor' },
      { email: 'you@northstar.local', role: 'viewer' },
    ],
    revisions: [],
    comments: [],
    revision: 1,
  };
}
