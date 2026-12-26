import { Component, inject } from '@angular/core';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';

@Component({
  selector: 'ns-sheet-tabs',
  templateUrl: './sheet-tabs.html',
  styleUrl: './sheet-tabs.css',
})
export class SheetTabs {
  readonly store = inject(WorkbookStore);
  readonly feedback = inject(FeedbackService);

  showSheetList(): void {
    const count = this.store.workbook()?.sheets.length ?? 0;
    this.feedback.notify(`${count} sheet${count === 1 ? '' : 's'} in this workbook.`);
  }
}
