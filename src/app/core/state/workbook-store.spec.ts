import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workbook } from '../models/workbook.model';
import { createInitialWorkbook } from '../../domain/initial-workbook';
import { WORKBOOK_REPOSITORY, type WorkbookRepository } from '../data-access/workbook.repository';
import { WorkbookStore } from './workbook-store';

describe('WorkbookStore', () => {
  let store: WorkbookStore;
  let repository: WorkbookRepository;

  beforeEach(async () => {
    vi.useFakeTimers();
    repository = {
      load: async () => createInitialWorkbook(),
      save: async (_workbook: Workbook) => {},
    };
    TestBed.configureTestingModule({
      providers: [WorkbookStore, { provide: WORKBOOK_REPOSITORY, useValue: repository }],
    });
    store = TestBed.inject(WorkbookStore);
    await store.initialize();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('commits edits and restores them through undo and redo', () => {
    store.selectCell('B3');
    store.beginEdit('190000');
    store.commitEdit();

    expect(store.canUndo()).toBe(true);
    expect(store.displayCell('B3')).toBe('190000');
    expect(store.displayCell('F6')).toBe('1224800');

    store.undo();
    expect(store.canRedo()).toBe(true);
    expect(store.displayCell('B3')).toBe('184500');

    store.redo();
    expect(store.displayCell('B3')).toBe('190000');
  });

  it('extends and contracts a cell range while moving with Shift+Arrow', () => {
    store.selectCell('B3');
    store.moveSelection(0, 1, true);

    expect(store.rangeAnchor()).toBe('B3');
    expect(store.activeCell()).toBe('C3');
    expect(store.isSelected('B3')).toBe(true);
    expect(store.isSelected('C3')).toBe(true);
    expect(store.isSelected('D3')).toBe(false);

    store.moveSelection(0, -1, true);
    expect(store.activeCell()).toBe('B3');
    expect(store.isSelected('C3')).toBe(false);

    store.moveSelection(1, 0, true);
    expect(store.isSelected('B3')).toBe(true);
    expect(store.isSelected('B4')).toBe(true);
  });

  it('commits a formula entered through the formula-bar edit draft', () => {
    store.addSheet();
    store.setCellInput('A1', '2');
    store.selectCell('B1');
    store.beginEdit(undefined, 'formula-bar');
    store.updateEditDraft('=A1+3');

    expect(store.editSource()).toBe('formula-bar');
    expect(store.commitEdit()).toBe(true);
    expect(store.cell('B1')?.input).toBe('=A1+3');
    expect(store.editSource()).toBeNull();
    expect(store.displayCell('B1')).toBe('5');
  });

  it('keeps a newly added sheet active and isolated from the current sheet', () => {
    store.addSheet();

    expect(store.workbook()?.sheets).toHaveLength(2);
    expect(store.activeSheet()?.name).toBe('Sheet 2');
    expect(store.displayCell('B3')).toBe('');

    store.activateSheet('sheet-1');
    expect(store.displayCell('B3')).toBe('184500');
  });

  it('inserts and deletes rows while moving cell contents and formula references', () => {
    store.selectCell('B3');

    expect(store.insertRow()).toBe(true);
    expect(store.cell('B4')?.input).toBe('184500');
    expect(store.displayCell('F7')).toBe('1219300');

    expect(store.deleteRow()).toBe(true);
    expect(store.displayCell('B6')).toBe('#REF!');
    expect(store.rowCount()).toBe(10_000);
  });

  it('inserts and deletes columns while preserving formulas and resizes rows and columns', () => {
    store.selectCell('B3');

    expect(store.insertColumn()).toBe(true);
    expect(store.cell('C3')?.input).toBe('184500');
    expect(store.displayCell('G6')).toBe('1219300');

    store.selectCell('B3');
    expect(store.deleteColumn()).toBe(true);
    expect(store.cell('B3')?.input).toBe('184500');
    expect(store.displayCell('F6')).toBe('1219300');

    store.setRowHeight(2, 42);
    store.setColumnWidth(1, 180);
    expect(store.rowHeight(2)).toBe(42);
    expect(store.columnWidth(1)).toBe(180);
  });

  it('pastes ranges with translated formulas and applies styles to the selection', () => {
    store.setCellInput('B3', '=A3*2');
    store.selectRange('B3', 'C4');
    store.toggleStyle('bold');
    store.setAlignment('center');
    store.setBorder('outer');
    store.setWrap(true);
    expect(store.cellStyle('B3').bold).toBe(true);
    expect(store.cellStyle('C4').bold).toBe(true);
    expect(store.cellStyle('C4').align).toBe('center');
    expect(store.cellStyle('C4').border).toBe('outer');
    expect(store.cellStyle('C4').wrap).toBe(true);
    expect(store.hasBorder('B3', 'top')).toBe(true);
    expect(store.hasBorder('B3', 'bottom')).toBe(false);
    store.selectCell('D5');
    expect(store.hasBorder('B3', 'top')).toBe(true);

    store.selectCell('C4');
    store.pasteText('=A3*2\tvalue', 'B3');
    expect(store.cell('C4')?.input).toBe('=B4*2');
    expect(store.cell('D4')?.input).toBe('value');
  });

  it('fills selected cells by copying formulas with relative references', () => {
    store.setCellInput('H20', '=A20*2');
    store.selectRange('H20', 'H22');
    store.fillSelection('down');

    expect(store.cell('H21')?.input).toBe('=A21*2');
    expect(store.cell('H22')?.input).toBe('=A22*2');
  });

  it('enforces list validation and filters or sorts rows', () => {
    store.selectCell('G20');
    store.setValidationList(['Open', 'Closed']);
    expect(store.setCellInput('G20', 'Unknown')).toBe(false);
    expect(store.cell('G20')?.input).toBe('');
    expect(store.setCellInput('G20', 'Open')).toBe(true);

    store.setFilter(0, 'Product sales');
    store.setFilterEnabled(true);
    expect(store.isRowVisible(2)).toBe(true);
    expect(store.isRowVisible(3)).toBe(false);
    expect(store.activeCell()).toBe('G3');

    store.setFilterEnabled(false);
    store.addSheet();
    store.setCellInput('A2', 'zebra');
    store.setCellInput('A3', 'apple');
    store.setCellInput('B2', '10');
    store.setCellInput('B3', '2');
    store.setCellInput('C2', '=B2*2');
    store.setCellInput('C3', '=B3*2');
    store.sortByColumn(0, 'ascending');
    expect(store.cell('A2')?.input).toBe('apple');
    expect(store.cell('A3')?.input).toBe('zebra');
    expect(store.displayCell('C2')).toBe('4');
    expect(store.displayCell('C3')).toBe('20');
  });

  it('imports and exports CSV and inserts editable chart definitions', () => {
    expect(store.importCsv('Name,Amount\n"North, Star",120\nFormula,=10*2')).toBe(true);
    expect(store.cell('A1')?.input).toBe('Name');
    expect(store.cell('A2')?.input).toBe('North, Star');
    expect(store.cell('B3')?.input).toBe('=10*2');

    const csv = store.exportSheetCsv();
    expect(csv).toContain('"North, Star",120');
    expect(csv).toContain('Formula,=10*2');

    expect(store.addChart('A1:B3', 'line', 'Revenue')).toBe(true);
    expect(store.charts()).toHaveLength(1);
    expect(store.charts()[0].title).toBe('Revenue');
    expect(store.charts()[0].range).toBe('A1:B3');
    expect(store.addChart('A1:A1')).toBe(false);
    expect(
      store.updateChart(store.charts()[0]!.id, {
        range: 'B3:B1',
        sort: 'ascending',
        x: -10,
        width: 200,
      }),
    ).toBe(true);
    expect(store.charts()[0]).toMatchObject({
      range: 'B1:B3',
      sort: 'ascending',
      x: 0,
      width: 300,
    });
    expect(store.updateChart(store.charts()[0]!.id, { range: 'ZZ1:ZZ2' })).toBe(false);
  });

  it('exports and restores a workbook backup', () => {
    store.setCellInput('A1', 'Restored value');
    const backup = store.exportWorkbookJson();
    expect(store.restoreWorkbookJson(backup)).toBe(true);
    expect(store.cell('A1')?.input).toBe('Restored value');
    expect(store.restoreWorkbookJson('{')).toBe(false);
  });

  it('records revisions, sharing, comments, and conflict resolution choices', () => {
    store.setCellInput('A1', 'A first change');
    expect(store.revisions().length).toBeGreaterThan(0);

    expect(store.shareWorkbook('editor@example.com', 'editor')).toBe(true);
    expect(store.shares().some((share) => share.email === 'editor@example.com')).toBe(true);
    expect(store.shareWorkbook('bad-address', 'viewer')).toBe(false);

    expect(store.addComment('Review this cell')).toBe(true);
    expect(store.comments()).toHaveLength(1);
    store.resolveComment(store.comments()[0].id);
    expect(store.comments()[0].resolved).toBe(true);

    const revisionId = store.revisions()[0].id;
    store.setCellInput('A1', 'A later change');
    expect(store.restoreRevision(revisionId)).toBe(true);
  });
});
