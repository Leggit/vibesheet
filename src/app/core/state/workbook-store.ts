import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  CellAlignment,
  CellBorder,
  CellReference,
  CellStyle,
  NumberFormat,
  SpreadsheetCell,
} from '../models/cell.model';
import type {
  ChartType,
  ChartSortOrder,
  ShareRole,
  Sheet,
  Workbook,
  WorkbookChart,
  WorkbookComment,
  WorkbookPresence,
  WorkbookRevision,
} from '../models/workbook.model';
import { WorkbookPersistence } from '../data-access/workbook-persistence';
import { WorkbookHistory } from './workbook-history';
import { WorkbookSelectionState, type EditSource } from './workbook-selection-state';
import {
  COLUMN_COUNT,
  MAX_COLUMN_COUNT,
  MAX_ROW_COUNT,
  ROW_COUNT,
  columnLabel,
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from '../../domain/cell-references';
import { createInitialWorkbook } from '../../domain/initial-workbook';
import { evaluateCell, formatCellValue } from '../../domain/formula-engine';
import {
  copyCell,
  mutableCell,
  sortSheetRows,
  shiftSheetDimension,
  translateFormula,
} from '../../domain/workbook-operations';
import { csvToCells, exportSheetCsv, parseCsv } from '../../domain/csv-workbook';
import { parseChartRange } from '../../domain/chart-data';

type ToggleableStyle = 'bold' | 'italic' | 'underline';
const EMPTY_STYLE: CellStyle = {};

@Injectable({ providedIn: 'root' })
export class WorkbookStore {
  private readonly persistence = inject(WorkbookPersistence);
  private readonly history = inject(WorkbookHistory);
  private readonly workbookState = signal<Workbook | null>(null);
  private initialization: Promise<void> | null = null;

  readonly workbook = this.workbookState.asReadonly();
  readonly activeSheetId = signal('sheet-1');
  readonly saveStatus = this.persistence.status;
  readonly loadError = signal<string | null>(null);
  readonly canUndo = this.history.canUndo;
  readonly canRedo = this.history.canRedo;
  readonly activeSheet = computed(
    () => this.workbook()?.sheets.find((sheet) => sheet.id === this.activeSheetId()) ?? null,
  );
  readonly charts = computed(
    () => this.workbook()?.charts?.filter((chart) => chart.sheetId === this.activeSheetId()) ?? [],
  );
  private readonly selection = new WorkbookSelectionState();
  readonly activeCell = this.selection.activeCell;
  readonly rangeAnchor = this.selection.rangeAnchor;
  readonly editDraft = this.selection.editDraft;
  readonly editSource = this.selection.editSource;
  readonly formulaValue = computed(() => {
    const draft = this.editDraft();
    if (draft?.reference === this.activeCell()) {
      return draft.value;
    }
    return this.cell(this.activeCell())?.input ?? '';
  });
  readonly selectionSummary = computed(() => this.selection.summary(this.activeSheet()));
  readonly validationError = signal<string | null>(null);
  readonly revisions = computed(() => this.workbook()?.revisions ?? []);
  readonly comments = computed(() => this.workbook()?.comments ?? []);
  readonly shares = computed(() => this.workbook()?.shares ?? []);
  readonly identity = computed(() => this.workbook()?.identity ?? null);
  readonly canEdit = computed(() => {
    const workbook = this.workbook();
    const identity = workbook?.identity;
    if (!identity) return true;
    const ownShare = workbook?.shares?.find((share) => share.email === identity.email);
    return workbook?.owner?.id === identity.id || ownShare?.role === 'editor';
  });
  readonly presence = signal<WorkbookPresence[]>([]);
  readonly conflict = signal<Workbook | null>(null);
  private readonly channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('northstar-workbook') : null;
  private readonly clientId = crypto.randomUUID();

  constructor() {
    this.channel?.addEventListener('message', (event: MessageEvent) => {
      const message = event.data as
        | { type: 'workbook'; workbook: Workbook; clientId: string }
        | { type: 'presence'; presence: WorkbookPresence };
      if (message.type === 'presence') {
        if (message.presence.clientId === this.clientId) return;
        this.presence.update((items) => [
          ...items.filter((item) => item.clientId !== message.presence.clientId),
          message.presence,
        ]);
      } else if (
        message.type === 'workbook' &&
        message.clientId !== this.clientId &&
        message.workbook.id === this.workbook()?.id
      ) {
        const localRevision = this.workbook()?.revision ?? 0;
        const remoteRevision = message.workbook.revision ?? 0;
        if (remoteRevision > localRevision) {
          this.conflict.set(message.workbook);
        }
      }
    });
  }

  initialize(): Promise<void> {
    this.initialization ??= this.loadWorkbook();
    return this.initialization;
  }

  cell(reference: CellReference): SpreadsheetCell | undefined {
    return this.activeSheet()?.cells[reference];
  }

  cellStyle(reference: CellReference): CellStyle {
    return this.cell(reference)?.style ?? EMPTY_STYLE;
  }

  displayCell(reference: CellReference): string {
    const sheet = this.activeSheet();
    const cell = sheet?.cells[reference];
    if (!sheet || !cell) {
      return '';
    }
    return formatCellValue(evaluateCell(sheet, reference), cell.style.numberFormat);
  }

  referenceAt(row: number, column: number): CellReference {
    return createCellReference(row, column);
  }

  selectCell(reference: CellReference, extend = false): boolean {
    const selected = this.selection.selectCell(reference, this.activeSheet(), extend);
    this.broadcastPresence();
    return selected;
  }

  isSelected(reference: CellReference): boolean {
    return this.selection.isSelected(reference);
  }

  moveSelection(rowDelta: number, columnDelta: number, extend = false): void {
    this.selection.moveSelection(this.activeSheet(), rowDelta, columnDelta, extend);
    this.broadcastPresence();
  }

  selectRange(anchor: CellReference, focus: CellReference): boolean {
    return this.selection.selectRange(anchor, focus, this.activeSheet());
  }

  extendRange(reference: CellReference): boolean {
    return this.selection.extendRange(reference, this.activeSheet());
  }

  beginEdit(initialValue?: string, source: EditSource = 'grid'): void {
    const current = this.activeCell();
    const value = initialValue ?? this.cell(current)?.input ?? '';
    this.selection.beginEdit(value, source);
  }

  updateEditDraft(value: string): void {
    this.selection.updateEditDraft(value);
  }

  commitEdit(): boolean {
    const draft = this.editDraft();
    if (!draft) {
      return true;
    }
    if (!this.isValidCellInput(draft.reference, draft.value)) {
      this.validationError.set('Choose one of the allowed values for this cell.');
      return false;
    }
    this.validationError.set(null);
    this.editDraft.set(null);
    this.editSource.set(null);
    if (draft.value !== (this.cell(draft.reference)?.input ?? '')) {
      this.writeCellInput(draft.reference, draft.value, `Updated ${draft.reference}`);
    }
    return true;
  }

  cancelEdit(): void {
    this.selection.cancelEdit();
  }

  setCellInput(
    reference: CellReference,
    value: string,
    description = `Updated ${reference}`,
  ): boolean {
    if (!this.isValidCellInput(reference, value)) {
      this.validationError.set('Choose one of the allowed values for this cell.');
      return false;
    }
    this.validationError.set(null);
    this.writeCellInput(reference, value, description);
    return true;
  }

  private writeCellInput(reference: CellReference, value: string, description: string): void {
    this.transact(description, (workbook) => {
      const sheet = this.findSheet(workbook);
      const current = sheet.cells[reference];
      if (value === '' && !Object.keys(current?.style ?? {}).length) {
        delete sheet.cells[reference];
      } else {
        sheet.cells[reference] = {
          input: value,
          style: current?.style ?? {},
        };
      }
    });
  }

  toggleStyle(property: ToggleableStyle): void {
    if (!this.canMutateSelection()) {
      return;
    }
    this.transact(`Changed ${property} formatting`, (workbook) => {
      const sheet = this.findSheet(workbook);
      const nextValue = !this.cellStyle(this.activeCell())[property];
      this.forEachSelected((reference) => {
        mutableCell(sheet, reference).style[property] = nextValue;
      });
    });
  }

  setNumberFormat(format: NumberFormat): void {
    this.updateSelectedCellStyle('numberFormat', format, `Applied ${format} format`);
  }

  setColor(property: 'color' | 'background', value: string): void {
    this.updateSelectedCellStyle(property, value, `Changed cell ${property}`);
  }

  setAlignment(value: CellAlignment): void {
    this.updateSelectedCellStyle('align', value, 'Changed cell alignment');
  }

  setBorder(value: CellBorder): void {
    if (!this.canMutateSelection()) {
      return;
    }
    const bounds = this.selectionBounds();
    if (!bounds) {
      return;
    }
    this.transact(`Applied ${value} borders`, (workbook) => {
      const sheet = this.findSheet(workbook);
      this.forEachSelected((reference) => {
        const coordinate = parseCellReference(reference);
        if (!coordinate) {
          return;
        }
        const cell = mutableCell(sheet, reference);
        cell.style.border = value;
        if (value === 'outer') {
          cell.style.borderEdges = {
            top: coordinate.row === bounds.minRow,
            right: coordinate.column === bounds.maxColumn,
            bottom: coordinate.row === bounds.maxRow,
            left: coordinate.column === bounds.minColumn,
          };
        } else {
          delete cell.style.borderEdges;
        }
      });
    });
  }

  setWrap(value: boolean): void {
    this.updateSelectedCellStyle(
      'wrap',
      value,
      value ? 'Wrapped cell text' : 'Unwrapped cell text',
    );
  }

  setValidationList(values: readonly string[]): void {
    if (!this.canMutateSelection()) {
      return;
    }
    const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
    if (!normalized.length) {
      this.validationError.set('Enter at least one allowed value.');
      return;
    }
    this.validationError.set(null);
    this.transact('Added data validation', (workbook) => {
      const sheet = this.findSheet(workbook);
      this.forEachSelected((reference) => {
        const cell = mutableCell(sheet, reference);
        cell.style.validation = { type: 'list', values: normalized };
      });
    });
  }

  clearValidation(): void {
    if (!this.canMutateSelection()) {
      return;
    }
    this.transact('Removed data validation', (workbook) => {
      const sheet = this.findSheet(workbook);
      this.forEachSelected((reference) => {
        const cell = sheet.cells[reference];
        if (cell) {
          const style = { ...cell.style };
          delete style.validation;
          cell.style = style;
        }
      });
    });
  }

  rowCount(): number {
    const sheet = this.activeSheet();
    return sheet ? sheetRowCount(sheet) : ROW_COUNT;
  }

  columnCount(): number {
    const sheet = this.activeSheet();
    return sheet ? sheetColumnCount(sheet) : COLUMN_COUNT;
  }

  columnWidth(column: number): number {
    return this.activeSheet()?.columnWidths?.[column] ?? 120;
  }

  rowHeight(row: number): number {
    return this.activeSheet()?.rowHeights?.[row] ?? 27;
  }

  setColumnWidth(column: number, width: number): void {
    const normalized = Math.max(48, Math.min(500, Math.round(width)));
    this.transact('Resized column', (workbook) => {
      const sheet = this.findSheet(workbook);
      sheet.columnWidths = { ...sheet.columnWidths, [column]: normalized };
    });
  }

  setRowHeight(row: number, height: number): void {
    const normalized = Math.max(20, Math.min(120, Math.round(height)));
    this.transact('Resized row', (workbook) => {
      const sheet = this.findSheet(workbook);
      sheet.rowHeights = { ...sheet.rowHeights, [row]: normalized };
    });
  }

  insertRow(): boolean {
    return this.changeDimension('row', 1);
  }

  deleteRow(): boolean {
    return this.changeDimension('row', -1);
  }

  insertColumn(): boolean {
    return this.changeDimension('column', 1);
  }

  deleteColumn(): boolean {
    return this.changeDimension('column', -1);
  }

  setFrozenRows(count: number): void {
    this.transact('Changed frozen rows', (workbook) => {
      this.findSheet(workbook).frozenRows = Math.max(0, Math.min(this.rowCount() - 1, count));
    });
  }

  setFrozenColumns(count: number): void {
    this.transact('Changed frozen columns', (workbook) => {
      this.findSheet(workbook).frozenColumns = Math.max(0, Math.min(this.columnCount() - 1, count));
    });
  }

  isRowVisible(row: number): boolean {
    if (row === 0 || !this.filterEnabled()) {
      return true;
    }
    const sheet = this.activeSheet();
    const filters = sheet?.filters;
    if (!sheet || !filters) {
      return true;
    }
    return Object.entries(filters).every(([column, expected]) => {
      const reference = createCellReference(row, Number(column));
      return this.displayCell(reference) === expected;
    });
  }

  filterOptions(column: number): string[] {
    const sheet = this.activeSheet();
    if (!sheet) {
      return [];
    }
    const values = new Set<string>();
    for (let row = 1; row < sheetRowCount(sheet); row += 1) {
      const value = this.displayCell(createCellReference(row, column));
      if (value) {
        values.add(value);
      }
    }
    return [...values].sort((first, second) => first.localeCompare(second));
  }

  setFilter(column: number, value: string): void {
    this.transact(value ? 'Filtered rows' : 'Cleared filter', (workbook) => {
      const sheet = this.findSheet(workbook);
      const filters = { ...sheet.filters };
      if (value) {
        filters[column] = value;
      } else {
        delete filters[column];
      }
      sheet.filters = filters;
    });
    this.ensureActiveSelectionVisible();
  }

  filterEnabled(): boolean {
    return this.activeSheet()?.filterEnabled ?? false;
  }

  getFilter(column: number): string {
    return this.activeSheet()?.filters?.[column] ?? '';
  }

  setFilterEnabled(enabled: boolean): void {
    this.transact(enabled ? 'Enabled filters' : 'Disabled filters', (workbook) => {
      this.findSheet(workbook).filterEnabled = enabled;
    });
    this.ensureActiveSelectionVisible();
  }

  sortByColumn(column: number, direction: 'ascending' | 'descending'): void {
    this.transact(`Sorted column ${columnLabel(column)} ${direction}`, (workbook) => {
      const sheet = this.findSheet(workbook);
      const rowMapping = sortSheetRows(sheet, column, direction);
      const active = parseCellReference(this.activeCell());
      if (active && rowMapping.has(active.row)) {
        this.activeCell.set(createCellReference(rowMapping.get(active.row)!, active.column));
      }
    });
  }

  clearSelection(): void {
    if (!this.canMutateSelection()) {
      return;
    }
    this.transact('Cleared cells', (workbook) => {
      const sheet = this.findSheet(workbook);
      this.forEachSelected((reference) => {
        const cell = sheet.cells[reference];
        if (cell) {
          cell.input = '';
        }
      });
    });
  }

  selectionValues(): string[][] {
    const bounds = this.selectionBounds();
    const sheet = this.activeSheet();
    if (!bounds || !sheet) {
      return [];
    }
    const count = (bounds.maxRow - bounds.minRow + 1) * (bounds.maxColumn - bounds.minColumn + 1);
    if (count > 100_000) {
      this.validationError.set('Copy selections of 100,000 cells or fewer.');
      return [];
    }
    return Array.from({ length: bounds.maxRow - bounds.minRow + 1 }, (_, rowOffset) =>
      Array.from({ length: bounds.maxColumn - bounds.minColumn + 1 }, (_, columnOffset) => {
        const reference = createCellReference(
          bounds.minRow + rowOffset,
          bounds.minColumn + columnOffset,
        );
        return sheet.cells[reference]?.input ?? '';
      }),
    );
  }

  selectionOrigin(): CellReference {
    const bounds = this.selectionBounds();
    return createCellReference(bounds?.minRow ?? 0, bounds?.minColumn ?? 0);
  }

  pasteText(text: string, sourceOrigin?: CellReference): void {
    const rows = text
      .replace(/\r\n?/g, '\n')
      .replace(/\n$/, '')
      .split('\n')
      .map((row) => row.split('\t'));
    const origin = parseCellReference(this.activeCell());
    const sheet = this.activeSheet();
    if (!origin || !sheet) {
      return;
    }
    const height = rows.length;
    const width = rows.reduce((maximum, row) => Math.max(maximum, row.length), 0);
    const source = sourceOrigin ? parseCellReference(sourceOrigin) : null;
    if (sourceOrigin && !source) {
      this.validationError.set('The copied range origin is invalid.');
      return;
    }
    if (
      origin.row + height > MAX_ROW_COUNT ||
      origin.column + width > MAX_COLUMN_COUNT ||
      height * width > 100_000
    ) {
      this.validationError.set('The pasted range exceeds the sheet size limit.');
      return;
    }
    for (let rowOffset = 0; rowOffset < height; rowOffset += 1) {
      for (let columnOffset = 0; columnOffset < (rows[rowOffset]?.length ?? 0); columnOffset += 1) {
        const destination = createCellReference(
          origin.row + rowOffset,
          origin.column + columnOffset,
        );
        const value = rows[rowOffset]?.[columnOffset] ?? '';
        if (!this.isValidCellInput(destination, value)) {
          this.validationError.set(`Paste rejected by validation at ${destination}.`);
          return;
        }
      }
    }
    const rowDelta = source ? origin.row - source.row : 0;
    const columnDelta = source ? origin.column - source.column : 0;
    this.validationError.set(null);
    this.transact('Pasted cells', (workbook) => {
      const target = this.findSheet(workbook);
      target.rowCount = Math.max(sheetRowCount(target), origin.row + height);
      target.columnCount = Math.max(sheetColumnCount(target), origin.column + width);
      rows.forEach((values, rowOffset) =>
        values.forEach((value, columnOffset) => {
          const destination = createCellReference(
            origin.row + rowOffset,
            origin.column + columnOffset,
          );
          mutableCell(target, destination).input = translateFormula(value, rowDelta, columnDelta);
        }),
      );
    });
  }

  hasBorder(reference: CellReference, edge: 'top' | 'right' | 'bottom' | 'left'): boolean {
    const style = this.cellStyle(reference);
    if (style.border === 'all') {
      return true;
    }
    return style.border === 'outer' && style.borderEdges?.[edge] === true;
  }

  isCellFrozen(reference: CellReference): boolean {
    const sheet = this.activeSheet();
    const coordinate = parseCellReference(reference);
    return Boolean(
      sheet &&
      coordinate &&
      (coordinate.row < (sheet.frozenRows ?? 0) || coordinate.column < (sheet.frozenColumns ?? 0)),
    );
  }

  fillSelection(direction: 'down' | 'right'): void {
    const bounds = this.selectionBounds();
    if (!bounds || !this.canMutateSelection()) {
      return;
    }
    this.transact(`Filled selection ${direction}`, (workbook) => {
      const sheet = this.findSheet(workbook);
      if (direction === 'down') {
        for (let row = bounds.minRow + 1; row <= bounds.maxRow; row += 1) {
          for (let column = bounds.minColumn; column <= bounds.maxColumn; column += 1) {
            copyCell(sheet, bounds.minRow, column, row, column);
          }
        }
      } else {
        for (let column = bounds.minColumn + 1; column <= bounds.maxColumn; column += 1) {
          for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
            copyCell(sheet, row, bounds.minColumn, row, column);
          }
        }
      }
    });
  }

  renameWorkbook(title: string): void {
    const normalized = title.trim() || 'Untitled spreadsheet';
    this.transact('Renamed spreadsheet', (workbook) => {
      workbook.title = normalized;
    });
  }

  exportSheetCsv(): string {
    const sheet = this.activeSheet();
    if (!sheet) {
      return '';
    }
    return exportSheetCsv(sheet);
  }

  importCsv(text: string): boolean {
    if (!this.activeSheet()) {
      return false;
    }
    const rows = parseCsv(text);
    if (!rows.length || rows.length > MAX_ROW_COUNT || rows[0].length > MAX_COLUMN_COUNT) {
      this.validationError.set('The CSV is outside the supported sheet size.');
      return false;
    }
    const width = rows.reduce((maximum, row) => Math.max(maximum, row.length), 0);
    if (rows.length * width > 100_000) {
      this.validationError.set('CSV imports are limited to 100,000 cells.');
      return false;
    }
    this.validationError.set(null);
    this.transact('Imported CSV', (workbook) => {
      const sheet = this.findSheet(workbook);
      sheet.cells = csvToCells(rows);
      sheet.rowCount = Math.max(rows.length, 1);
      sheet.columnCount = Math.max(width, 1);
      sheet.columnWidths = {};
      sheet.rowHeights = {};
      sheet.frozenRows = 0;
      sheet.frozenColumns = 0;
      sheet.filterEnabled = false;
      sheet.filters = {};
      for (const chart of workbook.charts ?? []) {
        if (chart.sheetId === sheet.id) {
          chart.range = 'A1';
        }
      }
    });
    return true;
  }

  exportWorkbookJson(): string {
    const workbook = this.workbook();
    return workbook ? JSON.stringify(workbook, null, 2) : '';
  }

  restoreWorkbookJson(text: string): boolean {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.validationError.set('The workbook backup is not valid JSON.');
      return false;
    }
    if (!this.isValidWorkbookJson(parsed)) {
      this.validationError.set('The file is not a supported Northstar workbook.');
      return false;
    }
    const workbook = parsed as Workbook;
    this.validationError.set(null);
    this.history.record(this.workbook() ?? workbook);
    const restored = structuredClone(workbook);
    restored.activity = [
      {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        description: 'Restored workbook backup',
      },
      ...restored.activity,
    ].slice(0, 50);
    this.workbookState.set(restored);
    this.activeSheetId.set(restored.activeSheetId);
    this.activeCell.set('A1');
    this.rangeAnchor.set(null);
    this.persistence.saveSoon(restored);
    return true;
  }

  selectedRangeText(): string {
    const bounds = this.selectionBounds();
    if (!bounds) {
      return 'A1';
    }
    const start = createCellReference(bounds.minRow, bounds.minColumn);
    const end = createCellReference(bounds.maxRow, bounds.maxColumn);
    return start === end ? start : `${start}:${end}`;
  }

  addChart(range = this.selectedRangeText(), type: ChartType = 'bar', title = 'Chart'): boolean {
    const sheet = this.activeSheet();
    const parsedRange = sheet && parseChartRange(sheet, range);
    if (!sheet || !parsedRange) {
      this.validationError.set('Choose a valid range containing at least two cells.');
      return false;
    }
    this.validationError.set(null);
    this.transact('Inserted chart', (workbook) => {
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

  updateChart(
    chartId: string,
    options: Partial<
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
    >,
  ): boolean {
    const workbook = this.workbook();
    const existing = workbook?.charts?.find((candidate) => candidate.id === chartId);
    if (!workbook || !existing) {
      return false;
    }
    if (options.range !== undefined) {
      const sheet = workbook.sheets.find((candidate) => candidate.id === existing.sheetId);
      const parsedRange = sheet && parseChartRange(sheet, options.range);
      if (!parsedRange) {
        this.validationError.set('Choose a valid range containing at least two cells.');
        return false;
      }
      options = { ...options, range: parsedRange.normalized };
    }

    this.validationError.set(null);
    this.transact('Edited chart', (workbook) => {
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
    this.transact('Removed chart', (workbook) => {
      workbook.charts = (workbook.charts ?? []).filter((chart) => chart.id !== chartId);
    });
  }

  setIdentity(name: string, email: string): void {
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedName || !normalizedEmail) return;
    this.transact('Updated identity', (workbook) => {
      workbook.identity = { id: crypto.randomUUID(), name: normalizedName, email: normalizedEmail };
    });
  }

  shareWorkbook(email: string, role: ShareRole): boolean {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      this.validationError.set('Enter a valid email address.');
      return false;
    }
    if (role === 'owner') {
      this.validationError.set('Only the existing owner can transfer ownership.');
      return false;
    }
    this.validationError.set(null);
    this.transact(`Shared workbook with ${normalized}`, (workbook) => {
      workbook.shares = [
        ...(workbook.shares ?? []).filter((share) => share.email !== normalized),
        { email: normalized, role },
      ];
      workbook.activity = [
        {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          description: `Granted ${role} access to ${normalized}`,
        },
        ...workbook.activity,
      ].slice(0, 50);
    });
    return true;
  }

  removeShare(email: string): void {
    this.transact('Removed workbook access', (workbook) => {
      workbook.shares = (workbook.shares ?? []).filter((share) => share.email !== email);
    });
  }

  addComment(text: string): boolean {
    const normalized = text.trim();
    if (!normalized) return false;
    this.transact('Added comment', (workbook) => {
      const comment: WorkbookComment = {
        id: crypto.randomUUID(),
        sheetId: this.activeSheetId(),
        reference: this.activeCell(),
        author: workbook.identity?.name ?? 'You',
        text: normalized,
        createdAt: new Date().toISOString(),
        resolved: false,
      };
      workbook.comments = [...(workbook.comments ?? []), comment];
    });
    return true;
  }

  resolveComment(commentId: string): void {
    this.transact('Resolved comment', (workbook) => {
      const comment = workbook.comments?.find((candidate) => candidate.id === commentId);
      if (comment) comment.resolved = true;
    });
  }

  restoreRevision(revisionId: string): boolean {
    const revision = this.revisions().find((candidate) => candidate.id === revisionId);
    if (!revision) return false;
    const restored = structuredClone(revision.workbook);
    restored.revision = (this.workbook()?.revision ?? 0) + 1;
    restored.revisions = this.revisions();
    restored.activity = [
      {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        description: 'Restored a previous version',
      },
      ...restored.activity,
    ].slice(0, 50);
    this.history.record(this.workbook()!);
    this.workbookState.set(restored);
    this.activeSheetId.set(restored.activeSheetId);
    this.persistence.saveSoon(restored);
    this.conflict.set(null);
    this.broadcastWorkbook(restored);
    return true;
  }

  keepRemoteConflictVersion(): void {
    const remote = this.conflict();
    if (!remote) return;
    this.workbookState.set(remote);
    this.activeSheetId.set(remote.activeSheetId);
    this.conflict.set(null);
    this.persistence.saveSoon(remote);
  }

  keepLocalConflictVersion(): void {
    const local = this.workbook();
    if (!local) return;
    this.conflict.set(null);
    this.persistence.saveSoon(local);
  }

  retrySave(): void {
    const workbook = this.workbook();
    if (workbook) this.persistence.saveSoon(workbook);
  }

  broadcastPresence(): void {
    const workbook = this.workbook();
    if (!workbook) return;
    this.channel?.postMessage({
      type: 'presence',
      presence: {
        clientId: this.clientId,
        name: workbook.identity?.name ?? 'You',
        activeCell: this.activeCell(),
        sheetId: this.activeSheetId(),
        seenAt: Date.now(),
      },
    });
  }

  activateSheet(sheetId: string): void {
    if (!this.workbook()?.sheets.some((sheet) => sheet.id === sheetId)) {
      return;
    }
    if (!this.commitEdit()) {
      return;
    }
    this.activeSheetId.set(sheetId);
    this.activeCell.set('A1');
    this.rangeAnchor.set(null);
    const workbook = this.workbook();
    if (workbook) {
      const next = { ...workbook, activeSheetId: sheetId };
      this.workbookState.set(next);
      this.persistence.saveSoon(next);
      this.broadcastWorkbook(next);
      this.broadcastPresence();
    }
  }

  addSheet(): boolean {
    if (!this.commitEdit()) {
      return false;
    }
    const current = this.workbook();
    if (!current) {
      return false;
    }
    const sheet: Sheet = {
      id: `sheet-${crypto.randomUUID()}`,
      name: `Sheet ${current.sheets.length + 1}`,
      cells: {},
    };
    this.transact('Added a sheet', (workbook) => {
      workbook.sheets.push(sheet);
      workbook.activeSheetId = sheet.id;
    });
    this.activeSheetId.set(sheet.id);
    this.activeCell.set('A1');
    this.rangeAnchor.set(null);
    return true;
  }

  undo(): void {
    const current = this.workbook();
    if (!current) {
      return;
    }
    const previous = this.history.undo(current);
    if (previous) {
      this.restore(previous, 'Undid last change');
    }
  }

  redo(): void {
    const current = this.workbook();
    if (!current) {
      return;
    }
    const next = this.history.redo(current);
    if (next) {
      this.restore(next, 'Restored change');
    }
  }

  private async loadWorkbook(): Promise<void> {
    try {
      const saved = await this.persistence.load();
      const workbook = saved ?? createInitialWorkbook();
      this.workbookState.set(workbook);
      this.activeSheetId.set(workbook.activeSheetId);
      this.persistence.markLoaded();
      if (!saved) {
        this.persistence.saveSoon(workbook);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The workbook could not be loaded.';
      this.loadError.set(message);
      this.persistence.markLoadFailed();
      console.error('Workbook loading failed.', error);
    }
  }

  private transact(description: string, mutate: (workbook: Workbook) => void): void {
    const current = this.workbook();
    if (!current) {
      return;
    }
    this.history.record(current);

    const activity = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      description,
    };
    const next = structuredClone(current);
    const revisionId = crypto.randomUUID();
    const revisionWorkbook = structuredClone(current);
    revisionWorkbook.revisions = [];
    const previousRevision: WorkbookRevision = {
      id: revisionId,
      at: new Date().toISOString(),
      description,
      workbook: revisionWorkbook,
    };
    next.revision = (current.revision ?? 0) + 1;
    next.revisions = [previousRevision, ...(current.revisions ?? [])].slice(0, 30);
    mutate(next);
    next.activity = [activity, ...next.activity].slice(0, 50);
    this.workbookState.set(next);
    this.activeSheetId.set(next.activeSheetId);
    this.persistence.saveSoon(next);
    this.broadcastWorkbook(next);
    this.broadcastPresence();
  }

  private restore(workbook: Workbook, description: string): void {
    const next = {
      ...workbook,
      activity: [
        { id: crypto.randomUUID(), at: new Date().toISOString(), description },
        ...workbook.activity,
      ].slice(0, 50),
    };
    this.workbookState.set(next);
    this.activeSheetId.set(next.activeSheetId);
    this.editDraft.set(null);
    this.editSource.set(null);
    this.persistence.saveSoon(next);
    this.broadcastWorkbook(next);
    this.broadcastPresence();
  }

  private updateSelectedCellStyle<K extends keyof CellStyle>(
    property: K,
    value: CellStyle[K],
    description: string,
  ): void {
    if (!this.canMutateSelection()) {
      return;
    }
    this.transact(description, (workbook) => {
      const sheet = this.findSheet(workbook);
      this.forEachSelected((reference) => {
        mutableCell(sheet, reference).style[property] = value;
      });
    });
  }

  private changeDimension(axis: 'row' | 'column', direction: 1 | -1): boolean {
    const currentSheet = this.activeSheet();
    const current = parseCellReference(this.activeCell());
    if (!currentSheet || !current) {
      return false;
    }
    const count = axis === 'row' ? sheetRowCount(currentSheet) : sheetColumnCount(currentSheet);
    const maximum = axis === 'row' ? MAX_ROW_COUNT : MAX_COLUMN_COUNT;
    if ((direction > 0 && count >= maximum) || (direction < 0 && count <= 1)) {
      return false;
    }

    const selectedIndex = axis === 'row' ? current.row : current.column;
    const index = selectedIndex;
    this.transact(`${direction > 0 ? 'Inserted' : 'Deleted'} ${axis}`, (workbook) => {
      shiftSheetDimension(this.findSheet(workbook), axis, index, direction);
    });

    const nextIndex = selectedIndex + (direction > 0 ? 1 : 0);
    const reference =
      axis === 'row'
        ? createCellReference(Math.min(nextIndex, this.rowCount() - 1), current.column)
        : createCellReference(current.row, Math.min(nextIndex, this.columnCount() - 1));
    this.activeCell.set(reference);
    this.rangeAnchor.set(null);
    return true;
  }

  private isValidWorkbookJson(value: unknown): value is Workbook {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const candidate = value as Partial<Workbook>;
    if (
      candidate.schemaVersion !== 1 ||
      typeof candidate.id !== 'string' ||
      typeof candidate.title !== 'string' ||
      typeof candidate.activeSheetId !== 'string' ||
      !Array.isArray(candidate.sheets) ||
      candidate.sheets.length === 0 ||
      !Array.isArray(candidate.activity)
    ) {
      return false;
    }
    return candidate.sheets.every(
      (sheet) =>
        !!sheet &&
        typeof sheet.id === 'string' &&
        typeof sheet.name === 'string' &&
        !!sheet.cells &&
        typeof sheet.cells === 'object',
    );
  }

  private canMutateSelection(): boolean {
    const bounds = this.selectionBounds();
    if (!bounds) {
      return false;
    }
    const count = (bounds.maxRow - bounds.minRow + 1) * (bounds.maxColumn - bounds.minColumn + 1);
    if (count > 100_000) {
      this.validationError.set('Select 100,000 cells or fewer for this operation.');
      return false;
    }
    this.validationError.set(null);
    return true;
  }

  private forEachSelected(action: (reference: CellReference) => void): void {
    this.selection.forEachSelected(action);
  }

  private isValidCellInput(reference: CellReference, value: string): boolean {
    if (!value) {
      return true;
    }
    const validation = this.cellStyle(reference).validation;
    return !validation || validation.values.includes(value);
  }

  private broadcastWorkbook(workbook: Workbook): void {
    this.channel?.postMessage({ type: 'workbook', workbook, clientId: this.clientId });
  }

  private ensureActiveSelectionVisible(): void {
    const current = parseCellReference(this.activeCell());
    if (!current || current.row === 0 || this.isRowVisible(current.row)) {
      return;
    }
    const row = Array.from({ length: this.rowCount() - 1 }, (_, index) => index + 1).find(
      (candidate) => this.isRowVisible(candidate),
    );
    this.activeCell.set(createCellReference(row ?? 0, current.column));
    this.selection.clearRangeAnchor();
  }

  private findSheet(workbook: Workbook): Sheet {
    const sheet = workbook.sheets.find((candidate) => candidate.id === this.activeSheetId());
    if (!sheet) {
      throw new Error(`The active sheet "${this.activeSheetId()}" does not exist.`);
    }
    return sheet;
  }

  private selectionBounds() {
    return this.selection.selectionBounds();
  }
}
