import type { CellReference, SpreadsheetCell } from './cell.model';

export interface Sheet {
  id: string;
  name: string;
  cells: Record<CellReference, SpreadsheetCell>;
  rowCount?: number;
  columnCount?: number;
  columnWidths?: Record<number, number>;
  rowHeights?: Record<number, number>;
  frozenRows?: number;
  frozenColumns?: number;
  filterEnabled?: boolean;
  filters?: Record<number, string>;
}

export interface WorkbookActivity {
  id: string;
  at: string;
  description: string;
}

export type ChartType = 'bar' | 'line' | 'pie';
export type ChartSortOrder = 'none' | 'ascending' | 'descending';

export interface WorkbookChart {
  id: string;
  sheetId: string;
  title: string;
  type: ChartType;
  range: string;
  position?: 'top-right';
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  sort?: ChartSortOrder;
  showLegend?: boolean;
  showLabels?: boolean;
}

export type ShareRole = 'owner' | 'editor' | 'viewer';

export interface WorkbookShare {
  email: string;
  role: ShareRole;
}

export interface WorkbookIdentity {
  id: string;
  name: string;
  email: string;
}

export interface WorkbookRevision {
  id: string;
  at: string;
  description: string;
  workbook: Workbook;
}

export interface WorkbookComment {
  id: string;
  sheetId: string;
  reference: string;
  author: string;
  text: string;
  createdAt: string;
  resolved: boolean;
}

export interface WorkbookPresence {
  clientId: string;
  name: string;
  activeCell: string;
  sheetId: string;
  seenAt: number;
}

export interface Workbook {
  schemaVersion: 1;
  id: string;
  title: string;
  activeSheetId: string;
  sheets: Sheet[];
  activity: WorkbookActivity[];
  charts?: WorkbookChart[];
  owner?: WorkbookIdentity;
  identity?: WorkbookIdentity;
  shares?: WorkbookShare[];
  revisions?: WorkbookRevision[];
  comments?: WorkbookComment[];
  revision?: number;
}
