import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  readonly message = signal<string | null>(null);
  private timeout: ReturnType<typeof setTimeout> | undefined;

  notify(message: string): void {
    this.message.set(message);
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.message.set(null), 2_800);
  }
}
