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
  ShareRole,
  Sheet,
  Workbook,
  WorkbookPresence,
  WorkbookRevision,
} from '../models/workbook.model';
import { WorkbookPersistence } from '../data-access/workbook-persistence';
import { WorkbookHistory } from './workbook-history';
import { WorkbookSelectionState, type EditSource } from './workbook-selection-state';
import { WorkbookCellCommands } from './workbook-cell-commands';
import { WorkbookClipboardCommands } from './workbook-clipboard-commands';
import { WorkbookSheetCommands } from './workbook-sheet-commands';
import { WorkbookChartCommands, type ChartUpdateOptions } from './workbook-chart-commands';
import { WorkbookCollaborationCommands } from './workbook-collaboration-commands';
import { WorkbookFileCommands } from './workbook-file-commands';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';
import {
  COLUMN_COUNT,
  ROW_COUNT,
  createCellReference,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from '../../domain/cell-references';
import { createInitialWorkbook } from '../../domain/initial-workbook';
import { evaluateCell, formatCellValue } from '../../domain/formula-engine';
import { mutableCell } from '../../domain/workbook-operations';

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
  private readonly commandContext: WorkbookStoreCommandContext = {
    workbook: () => this.workbook(),
    activeSheetId: () => this.activeSheetId(),
    activeSheet: () => this.activeSheet(),
    activeCell: () => this.activeCell(),
    selectedRangeText: () => this.selectedRangeText(),
    setValidationError: (message) => this.validationError.set(message),
    transact: (description, mutate) => this.transact(description, mutate),
    findSheet: (workbook) => this.findSheet(workbook),
    cellStyle: (reference) => this.cellStyle(reference),
    displayCell: (reference) => this.displayCell(reference),
    selectionBounds: () => this.selectionBounds(),
    forEachSelected: (action) => this.forEachSelected(action),
    canMutateSelection: () => this.canMutateSelection(),
    isValidCellInput: (reference, value) => this.isValidCellInput(reference, value),
    rowCount: () => this.rowCount(),
    columnCount: () => this.columnCount(),
    setActiveCell: (reference) => this.activeCell.set(reference),
    clearRangeAnchor: () => this.selection.clearRangeAnchor(),
    ensureActiveSelectionVisible: () => this.ensureActiveSelectionVisible(),
    restoreWorkbookBackup: (workbook) => this.restoreWorkbookBackup(workbook),
  };
  private readonly cellCommands = new WorkbookCellCommands(this.commandContext);
  private readonly clipboardCommands = new WorkbookClipboardCommands(this.commandContext);
  private readonly sheetCommands = new WorkbookSheetCommands(this.commandContext);
  private readonly chartCommands = new WorkbookChartCommands(this.commandContext);
  private readonly collaborationCommands = new WorkbookCollaborationCommands(this.commandContext);
  private readonly fileCommands = new WorkbookFileCommands(this.commandContext);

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

  toggleStyle(property: 'bold' | 'italic' | 'underline'): void {
    this.cellCommands.toggleStyle(property);
  }

  setNumberFormat(format: NumberFormat): void {
    this.cellCommands.setNumberFormat(format);
  }

  setColor(property: 'color' | 'background', value: string): void {
    this.cellCommands.setColor(property, value);
  }

  setAlignment(value: CellAlignment): void {
    this.cellCommands.setAlignment(value);
  }

  setBorder(value: CellBorder): void {
    this.cellCommands.setBorder(value);
  }

  setWrap(value: boolean): void {
    this.cellCommands.setWrap(value);
  }

  setValidationList(values: readonly string[]): void {
    this.cellCommands.setValidationList(values);
  }

  clearValidation(): void {
    this.cellCommands.clearValidation();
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
    this.sheetCommands.setColumnWidth(column, width);
  }

  setRowHeight(row: number, height: number): void {
    this.sheetCommands.setRowHeight(row, height);
  }

  insertRow(): boolean {
    return this.sheetCommands.insertRow();
  }

  deleteRow(): boolean {
    return this.sheetCommands.deleteRow();
  }

  insertColumn(): boolean {
    return this.sheetCommands.insertColumn();
  }

  deleteColumn(): boolean {
    return this.sheetCommands.deleteColumn();
  }

  setFrozenRows(count: number): void {
    this.sheetCommands.setFrozenRows(count);
  }

  setFrozenColumns(count: number): void {
    this.sheetCommands.setFrozenColumns(count);
  }

  isRowVisible(row: number): boolean {
    return this.sheetCommands.isRowVisible(row);
  }

  filterOptions(column: number): string[] {
    return this.sheetCommands.filterOptions(column);
  }

  setFilter(column: number, value: string): void {
    this.sheetCommands.setFilter(column, value);
  }

  filterEnabled(): boolean {
    return this.sheetCommands.filterEnabled();
  }

  getFilter(column: number): string {
    return this.sheetCommands.getFilter(column);
  }

  setFilterEnabled(enabled: boolean): void {
    this.sheetCommands.setFilterEnabled(enabled);
  }

  sortByColumn(column: number, direction: 'ascending' | 'descending'): void {
    this.sheetCommands.sortByColumn(column, direction);
  }

  clearSelection(): void {
    this.cellCommands.clearSelection();
  }

  selectionValues(): string[][] {
    return this.clipboardCommands.selectionValues();
  }

  selectionOrigin(): CellReference {
    return this.clipboardCommands.selectionOrigin();
  }

  pasteText(text: string, sourceOrigin?: CellReference): void {
    this.clipboardCommands.pasteText(text, sourceOrigin);
  }

  hasBorder(reference: CellReference, edge: 'top' | 'right' | 'bottom' | 'left'): boolean {
    return this.cellCommands.hasBorder(reference, edge);
  }

  isCellFrozen(reference: CellReference): boolean {
    return this.cellCommands.isCellFrozen(reference);
  }

  fillSelection(direction: 'down' | 'right'): void {
    this.clipboardCommands.fillSelection(direction);
  }

  renameWorkbook(title: string): void {
    const normalized = title.trim() || 'Untitled spreadsheet';
    this.transact('Renamed spreadsheet', (workbook) => {
      workbook.title = normalized;
    });
  }

  exportSheetCsv(): string {
    return this.fileCommands.exportSheetCsv();
  }

  importCsv(text: string): boolean {
    return this.fileCommands.importCsv(text);
  }

  exportWorkbookJson(): string {
    return this.fileCommands.exportWorkbookJson();
  }

  restoreWorkbookJson(text: string): boolean {
    return this.fileCommands.restoreWorkbookJson(text);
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
    return this.chartCommands.addChart(range, type, title);
  }

  updateChart(chartId: string, options: ChartUpdateOptions): boolean {
    return this.chartCommands.updateChart(chartId, options);
  }

  removeChart(chartId: string): void {
    this.chartCommands.removeChart(chartId);
  }

  setIdentity(name: string, email: string): void {
    this.collaborationCommands.setIdentity(name, email);
  }

  shareWorkbook(email: string, role: ShareRole): boolean {
    return this.collaborationCommands.shareWorkbook(email, role);
  }

  removeShare(email: string): void {
    this.collaborationCommands.removeShare(email);
  }

  addComment(text: string): boolean {
    return this.collaborationCommands.addComment(text);
  }

  resolveComment(commentId: string): void {
    this.collaborationCommands.resolveComment(commentId);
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

  private restoreWorkbookBackup(workbook: Workbook): void {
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
