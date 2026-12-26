import { InjectionToken } from '@angular/core';
import type { Workbook } from '../models/workbook.model';

export interface WorkbookRepository {
  load(): Promise<Workbook | null>;
  save(workbook: Workbook, expectedRevision?: number): Promise<void>;
  subscribe?: (listener: (workbook: Workbook) => void) => () => void;
}

export const WORKBOOK_REPOSITORY = new InjectionToken<WorkbookRepository>('WORKBOOK_REPOSITORY');
