import { computed, Injectable, signal } from '@angular/core';
import type { Workbook } from '../models/workbook.model';

@Injectable({ providedIn: 'root' })
export class WorkbookHistory {
  private readonly past = signal<Workbook[]>([]);
  private readonly future = signal<Workbook[]>([]);

  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);

  record(workbook: Workbook): void {
    this.past.update((past) => [...past.slice(-99), workbook]);
    this.future.set([]);
  }

  undo(current: Workbook): Workbook | null {
    const past = this.past();
    const previous = past.at(-1);
    if (!previous) {
      return null;
    }
    this.past.set(past.slice(0, -1));
    this.future.update((future) => [...future, current]);
    return previous;
  }

  redo(current: Workbook): Workbook | null {
    const future = this.future();
    const next = future.at(-1);
    if (!next) {
      return null;
    }
    this.future.set(future.slice(0, -1));
    this.past.update((past) => [...past, current]);
    return next;
  }
}
