import { inject, Injectable, signal } from '@angular/core';
import type { Workbook } from '../models/workbook.model';
import { FeedbackService } from '../services/feedback.service';
import { WORKBOOK_REPOSITORY } from './workbook.repository';

export type SaveStatus = 'loading' | 'saving' | 'saved' | 'error' | 'offline';

@Injectable({ providedIn: 'root' })
export class WorkbookPersistence {
  private readonly repository = inject(WORKBOOK_REPOSITORY);
  private readonly feedback = inject(FeedbackService);
  private saveQueue: Promise<void> = Promise.resolve();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saveRevision = 0;

  private readonly statusState = signal<SaveStatus>('loading');
  readonly status = this.statusState.asReadonly();

  constructor() {
    if (typeof window !== 'undefined') {
      if (!window.navigator.onLine) this.statusState.set('offline');
      window.addEventListener('offline', () => this.statusState.set('offline'));
      window.addEventListener('online', () => {
        if (this.statusState() !== 'error') {
          this.statusState.set('saved');
        }
      });
    }
  }

  load(): Promise<Workbook | null> {
    return this.repository.load();
  }

  markLoaded(): void {
    this.statusState.set('saved');
  }

  markLoadFailed(): void {
    this.statusState.set('error');
  }

  saveSoon(workbook: Workbook): void {
    const revision = ++this.saveRevision;
    const snapshot = structuredClone(workbook);
    this.statusState.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.persist(snapshot, revision);
    }, 250);
  }

  private persist(workbook: Workbook, revision: number): void {
    this.saveQueue = this.saveQueue
      .then(() => this.repository.save(workbook))
      .then(() => {
        if (revision === this.saveRevision) {
          this.statusState.set('saved');
        }
      })
      .catch((error: unknown) => {
        if (revision === this.saveRevision) {
          this.statusState.set('error');
          this.feedback.notify('Your changes could not be saved on this device.');
          console.error('Workbook save failed.', error);
        }
      });
  }
}
