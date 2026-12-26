import { Component, inject } from '@angular/core';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';
import { parseCellReference } from '../../domain/cell-references';

@Component({
  selector: 'ns-formula-bar',
  templateUrl: './formula-bar.html',
  styleUrl: './formula-bar.css',
})
export class FormulaBar {
  readonly store = inject(WorkbookStore);
  private readonly feedback = inject(FeedbackService);

  goToReference(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) {
      return;
    }

    event.preventDefault();
    const reference = event.target.value.toUpperCase();
    if (!parseCellReference(reference)) {
      this.feedback.notify('Enter a valid cell reference, like B12.');
    } else if (!this.commitDraft()) {
      return;
    } else if (!this.store.selectCell(reference)) {
      this.feedback.notify('That cell is outside this sheet.');
    }
  }

  beginEdit(): void {
    const draft = this.store.editDraft();
    const activeCell = this.store.activeCell();
    if (draft && draft.reference !== activeCell && !this.commitDraft()) {
      return;
    }
    this.store.beginEdit(
      draft?.reference === activeCell ? draft.value : undefined,
      'formula-bar',
    );
  }

  updateDraft(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      const draft = this.store.editDraft();
      const activeCell = this.store.activeCell();
      if (
        draft?.reference !== activeCell ||
        this.store.editSource() !== 'formula-bar'
      ) {
        if (draft && draft.reference !== activeCell && !this.commitDraft()) {
          return;
        }
        this.store.beginEdit(
          draft?.reference === activeCell ? draft.value : undefined,
          'formula-bar',
        );
      }
      this.store.updateEditDraft(event.target.value);
    }
  }

  handleFormulaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.commitDraft()) {
        this.store.moveSelection(1, 0);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.store.cancelEdit();
    }
  }

  commitOnBlur(): void {
    if (this.store.editDraft() && !this.commitDraft()) {
      this.feedback.notify(this.store.validationError() ?? 'The cell value could not be saved.');
    }
  }

  private commitDraft(): boolean {
    if (this.store.commitEdit()) {
      return true;
    }
    this.feedback.notify(this.store.validationError() ?? 'The cell value could not be saved.');
    return false;
  }
}
