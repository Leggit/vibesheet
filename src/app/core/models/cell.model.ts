export type CellReference = string;
export type NumberFormat = 'number' | 'currency' | 'percent';
export type CellAlignment = 'flex-start' | 'center' | 'flex-end';
export type CellBorder = 'none' | 'all' | 'outer';
export type CellBorderEdge = 'top' | 'right' | 'bottom' | 'left';
export type CellBorderEdges = Partial<Record<CellBorderEdge, boolean>>;

export interface CellValidation {
  type: 'list';
  values: string[];
}

export interface CellStyle {
  kind?: 'header' | 'section' | 'total' | 'net';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  numberFormat?: NumberFormat;
  color?: string;
  background?: string;
  align?: CellAlignment;
  border?: CellBorder;
  borderEdges?: CellBorderEdges;
  wrap?: boolean;
  validation?: CellValidation;
}

export interface SpreadsheetCell {
  input: string;
  style: CellStyle;
}

export interface CellCoordinate {
  column: number;
  row: number;
}

export interface CellRange {
  anchor: CellReference;
  focus: CellReference;
}

export type CellValue = number | string;
