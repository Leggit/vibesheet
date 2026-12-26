import { Component, inject } from '@angular/core';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';

@Component({
  selector: 'ns-status-bar',
  templateUrl: './status-bar.html',
  styleUrl: './status-bar.css',
})
export class StatusBar {
  readonly store = inject(WorkbookStore);
  readonly feedback = inject(FeedbackService);
}
