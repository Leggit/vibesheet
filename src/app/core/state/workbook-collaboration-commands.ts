import type { ShareRole, WorkbookComment } from '../models/workbook.model';
import type { WorkbookStoreCommandContext } from './workbook-store-command-context';

export class WorkbookCollaborationCommands {
  constructor(private readonly context: WorkbookStoreCommandContext) {}

  setIdentity(name: string, email: string): void {
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedName || !normalizedEmail) {
      return;
    }
    this.context.transact('Updated identity', (workbook) => {
      workbook.identity = {
        id: crypto.randomUUID(),
        name: normalizedName,
        email: normalizedEmail,
      };
    });
  }

  shareWorkbook(email: string, role: ShareRole): boolean {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      this.context.setValidationError('Enter a valid email address.');
      return false;
    }
    if (role === 'owner') {
      this.context.setValidationError('Only the existing owner can transfer ownership.');
      return false;
    }
    this.context.setValidationError(null);
    this.context.transact(`Shared workbook with ${normalized}`, (workbook) => {
      workbook.shares = [
        ...(workbook.shares ?? []).filter((share) => share.email !== normalized),
        { email: normalized, role },
      ];
      workbook.activity = [
        {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          description: `Granted ${role} access to ${normalized}`,
        },
        ...workbook.activity,
      ].slice(0, 50);
    });
    return true;
  }

  removeShare(email: string): void {
    this.context.transact('Removed workbook access', (workbook) => {
      workbook.shares = (workbook.shares ?? []).filter((share) => share.email !== email);
    });
  }

  addComment(text: string): boolean {
    const normalized = text.trim();
    if (!normalized) {
      return false;
    }
    this.context.transact('Added comment', (workbook) => {
      const comment: WorkbookComment = {
        id: crypto.randomUUID(),
        sheetId: this.context.activeSheetId(),
        reference: this.context.activeCell(),
        author: workbook.identity?.name ?? 'You',
        text: normalized,
        createdAt: new Date().toISOString(),
        resolved: false,
      };
      workbook.comments = [...(workbook.comments ?? []), comment];
    });
    return true;
  }

  resolveComment(commentId: string): void {
    this.context.transact('Resolved comment', (workbook) => {
      const comment = workbook.comments?.find((candidate) => candidate.id === commentId);
      if (comment) {
        comment.resolved = true;
      }
    });
  }
}
