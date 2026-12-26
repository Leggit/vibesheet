import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FeedbackService } from '../../core/services/feedback.service';
import { WorkbookStore } from '../../core/state/workbook-store';

@Component({
  selector: 'ns-workbook-header',
  imports: [RouterLink],
  templateUrl: './workbook-header.html',
  styleUrl: './workbook-header.css',
})
export class WorkbookHeader {
  readonly store = inject(WorkbookStore);
  private readonly feedback = inject(FeedbackService);
  readonly favorite = signal(false);
  readonly shareDialogOpen = signal(false);
  readonly historyDialogOpen = signal(false);
  readonly commentDialogOpen = signal(false);
  readonly shareEmail = signal('');
  readonly shareRole = signal<'editor' | 'viewer'>('editor');
  readonly commentText = signal('');
  readonly saveLabel = computed(() => {
    switch (this.store.saveStatus()) {
      case 'loading':
      case 'saving':
        return 'Saving…';
      case 'error':
        return 'Save failed';
      case 'offline':
        return 'Offline - kept on this device';
      default:
        return 'All changes saved';
    }
  });

  renameWorkbook(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.renameWorkbook(event.target.value);
    }
  }

  toggleFavorite(): void {
    const favorite = !this.favorite();
    this.favorite.set(favorite);
    this.feedback.notify(favorite ? 'Added to favorites.' : 'Removed from favorites.');
  }

  shareWorkbook(): void {
    this.shareDialogOpen.set(true);
  }

  closeDialogs(): void {
    this.shareDialogOpen.set(false);
    this.historyDialogOpen.set(false);
    this.commentDialogOpen.set(false);
  }

  openHistory(): void {
    this.historyDialogOpen.set(true);
  }

  openComments(): void {
    this.commentDialogOpen.set(true);
  }

  updateShareEmail(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.shareEmail.set(event.target.value);
  }

  updateShareRole(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const role = event.target.value;
      if (role === 'editor' || role === 'viewer') this.shareRole.set(role);
    }
  }

  submitShare(): void {
    if (this.store.shareWorkbook(this.shareEmail(), this.shareRole())) {
      this.feedback.notify(`Shared with ${this.shareEmail()}.`);
      this.shareEmail.set('');
    } else {
      this.feedback.notify(this.store.validationError() ?? 'Sharing could not be completed.');
    }
  }

  updateComment(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.commentText.set(event.target.value);
  }

  submitComment(): void {
    if (this.store.addComment(this.commentText())) {
      this.commentText.set('');
      this.feedback.notify('Comment added.');
    }
  }

  restoreRevision(revisionId: string): void {
    if (this.store.restoreRevision(revisionId)) {
      this.feedback.notify('Previous version restored.');
      this.historyDialogOpen.set(false);
    }
  }
}
