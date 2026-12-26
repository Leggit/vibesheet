import { Directive, ElementRef, HostListener, inject } from '@angular/core';
import { WorkbookStore } from '../../core/state/workbook-store';

export function focusGridCell(host: HTMLElement, reference: string): void {
  const activeCell = host.querySelector(`[data-cell="${reference}"]`);
  if (activeCell instanceof HTMLElement) {
    activeCell.focus({ preventScroll: true });
  } else {
    host.focus({ preventScroll: true });
  }
}

@Directive({ selector: '[nsGridKeyboard]' })
export class GridKeyboard {
  private readonly store = inject(WorkbookStore);
  private readonly host = inject(ElementRef<HTMLElement>);

  @HostListener('keydown', ['$event'])
  handleGridKeydown(event: KeyboardEvent): void {
    const isEditing = Boolean(this.store.editDraft());
    if (isEditing) {
      if (
        event.target instanceof HTMLInputElement &&
        event.target.classList.contains('cell-editor')
      ) {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          this.store.commitEdit();
          if (!this.store.editDraft()) {
            this.store.moveSelection(1, 0);
            this.focusActiveCell();
          }
        } else if (event.key === 'Escape') {
          event.preventDefault();
          this.store.cancelEdit();
          this.focusActiveCell();
        } else if (event.key === 'Tab') {
          event.preventDefault();
          this.store.commitEdit();
          if (!this.store.editDraft()) {
            this.store.moveSelection(0, event.shiftKey ? -1 : 1);
            this.focusActiveCell();
          }
        }
      }
      return;
    }

    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.store.redo() : this.store.undo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.store.redo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      this.store.toggleStyle('bold');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      this.store.toggleStyle('italic');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      this.store.fillSelection('down');
      return;
    }
    if (modifier && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      this.store.fillSelection('right');
      return;
    }

    const directions: Record<string, readonly [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Enter: [1, 0],
      Tab: [0, event.shiftKey ? -1 : 1],
    };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      this.store.moveSelection(
        direction[0],
        direction[1],
        event.shiftKey && event.key.startsWith('Arrow'),
      );
      this.focusActiveCell();
    } else if (event.key === 'F2') {
      event.preventDefault();
      this.store.beginEdit();
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      this.store.clearSelection();
    } else if (event.key.length === 1 && !modifier && !event.altKey) {
      event.preventDefault();
      this.store.beginEdit(event.key);
    }
  }

  private focusActiveCell(): void {
    focusGridCell(this.host.nativeElement, this.store.activeCell());
  }
}
