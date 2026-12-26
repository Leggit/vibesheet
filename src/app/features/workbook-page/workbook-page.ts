import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';
import { parseCellReference } from '../../domain/cell-references';
import { FormulaBar } from '../formula-bar/formula-bar';
import { FormattingToolbar } from '../formatting-toolbar/formatting-toolbar';
import { SheetGrid } from '../sheet-grid/sheet-grid';
import { SheetTabs } from '../sheet-tabs/sheet-tabs';
import { StatusBar } from '../status-bar/status-bar';
import { WorkbookHeader } from '../workbook-header/workbook-header';

type MenuAction =
  | 'undo'
  | 'redo'
  | 'clear'
  | 'fill-down'
  | 'fill-right'
  | 'freeze-rows'
  | 'freeze-columns'
  | 'insert-row'
  | 'insert-column'
  | 'insert-sheet'
  | 'insert-chart'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'currency'
  | 'percent'
  | 'number'
  | 'toggle-filter'
  | 'sort-ascending'
  | 'sort-descending'
  | 'clear-filter'
  | 'retry-save'
  | 'shortcuts';

@Component({
  selector: 'ns-workbook-page',
  imports: [FormulaBar, FormattingToolbar, SheetGrid, SheetTabs, StatusBar, WorkbookHeader],
  templateUrl: './workbook-page.html',
  styleUrl: './workbook-page.css',
})
export class WorkbookPage implements OnInit {
  readonly store = inject(WorkbookStore);
  readonly feedback = inject(FeedbackService);
  readonly menus = ['File', 'Edit', 'View', 'Insert', 'Format', 'Data', 'Tools', 'Help'];
  readonly openMenu = signal<string | null>(null);
  readonly menuPopoverLeft = signal(20);
  readonly shortcutDialogOpen = signal(false);

  ngOnInit(): void {
    void this.store.initialize();
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeMenu();
      this.shortcutDialogOpen.set(false);
    }
  }

  showMenu(menu: string, event: MouseEvent): void {
    if (event.currentTarget instanceof HTMLElement) {
      this.menuPopoverLeft.set(event.currentTarget.offsetLeft);
    }
    if (menu === 'Help') {
      this.shortcutDialogOpen.set(true);
      this.openMenu.set(null);
      return;
    }
    this.openMenu.set(this.openMenu() === menu ? null : menu);
  }

  runMenuAction(action: MenuAction): void {
    const coordinate = parseCellReference(this.store.activeCell());
    switch (action) {
      case 'undo':
        this.store.undo();
        break;
      case 'redo':
        this.store.redo();
        break;
      case 'clear':
        this.store.clearSelection();
        break;
      case 'fill-down':
        this.store.fillSelection('down');
        break;
      case 'fill-right':
        this.store.fillSelection('right');
        break;
      case 'freeze-rows': {
        const frozenRows = this.store.activeSheet()?.frozenRows ?? 0;
        this.store.setFrozenRows(frozenRows ? 0 : (coordinate?.row ?? 0) + 1);
        break;
      }
      case 'freeze-columns': {
        const frozenColumns = this.store.activeSheet()?.frozenColumns ?? 0;
        this.store.setFrozenColumns(frozenColumns ? 0 : (coordinate?.column ?? 0) + 1);
        break;
      }
      case 'insert-row':
        this.notifyInsert(this.store.insertRow(), 'Row inserted.', 'Cannot insert another row.');
        break;
      case 'insert-column':
        this.notifyInsert(
          this.store.insertColumn(),
          'Column inserted.',
          'Cannot insert another column.',
        );
        break;
      case 'insert-sheet':
        this.feedback.notify(
          this.store.addSheet()
            ? 'Sheet inserted.'
            : this.store.validationError() ?? 'The sheet could not be added.',
        );
        break;
      case 'insert-chart':
        this.feedback.notify(
          this.store.addChart(this.store.selectedRangeText(), 'bar', 'Chart')
            ? 'Chart inserted.'
            : 'Select a valid range to insert a chart.',
        );
        break;
      case 'bold':
        this.store.toggleStyle('bold');
        break;
      case 'italic':
        this.store.toggleStyle('italic');
        break;
      case 'underline':
        this.store.toggleStyle('underline');
        break;
      case 'currency':
        this.store.setNumberFormat('currency');
        break;
      case 'percent':
        this.store.setNumberFormat('percent');
        break;
      case 'number':
        this.store.setNumberFormat('number');
        break;
      case 'toggle-filter':
        this.store.setFilterEnabled(!this.store.filterEnabled());
        break;
      case 'sort-ascending':
        this.store.sortByColumn(coordinate?.column ?? 0, 'ascending');
        break;
      case 'sort-descending':
        this.store.sortByColumn(coordinate?.column ?? 0, 'descending');
        break;
      case 'clear-filter':
        this.store.setFilter(coordinate?.column ?? 0, '');
        break;
      case 'retry-save':
        this.store.retrySave();
        break;
      case 'shortcuts':
        this.shortcutDialogOpen.set(true);
        break;
    }
    this.closeMenu();
  }

  closeMenu(): void {
    this.openMenu.set(null);
  }

  downloadCsv(): void {
    this.downloadText(
      this.store.exportSheetCsv(),
      `${this.safeFileName(this.store.activeSheet()?.name ?? 'sheet')}.csv`,
      'text/csv;charset=utf-8',
    );
    this.feedback.notify('CSV downloaded. Formulas are preserved as formulas; formatting is not included.');
  }

  downloadWorkbook(): void {
    this.downloadText(
      this.store.exportWorkbookJson(),
      `${this.safeFileName(this.store.workbook()?.title ?? 'workbook')}.northstar.json`,
      'application/json;charset=utf-8',
    );
    this.feedback.notify('Workbook backup downloaded.');
  }

  importCsvFile(event: Event): void {
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.[0];
    if (!file) {
      return;
    }
    void file.text().then((text) => {
      if (this.store.importCsv(text)) {
        this.feedback.notify(`Imported ${file.name}. Formatting and formulas from the file are not applied.`);
      } else {
        this.feedback.notify(this.store.validationError() ?? 'The CSV could not be imported.');
      }
      if (input) {
        input.value = '';
      }
      this.closeMenu();
    });
  }

  restoreWorkbookFile(event: Event): void {
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.[0];
    if (!file) {
      return;
    }
    void file.text().then((text) => {
      if (this.store.restoreWorkbookJson(text)) {
        this.feedback.notify(`Restored ${file.name}.`);
      } else {
        this.feedback.notify(this.store.validationError() ?? 'The workbook backup could not be restored.');
      }
      if (input) {
        input.value = '';
      }
      this.closeMenu();
    });
  }

  printWorkbook(): void {
    this.closeMenu();
    window.print();
  }

  private downloadText(text: string, fileName: string, type: string): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  private safeFileName(value: string): string {
    return value.trim().replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').slice(0, 80) || 'northstar';
  }

  private notifyInsert(success: boolean, successMessage: string, errorMessage: string): void {
    this.feedback.notify(success ? successMessage : errorMessage);
  }
}
