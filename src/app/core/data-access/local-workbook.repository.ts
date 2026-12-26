import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import type { SpreadsheetCell } from '../models/cell.model';
import type { Sheet, Workbook } from '../models/workbook.model';
import type { WorkbookRepository } from './workbook.repository';

const STORAGE_KEY = 'northstar.workbook.v1';

@Injectable()
export class LocalWorkbookRepository implements WorkbookRepository {
  private readonly document = inject(DOCUMENT);
  private readonly channel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('northstar-workbook-storage')
    : null;

  async load(): Promise<Workbook | null> {
    const value = this.storage().getItem(STORAGE_KEY);
    if (value === null) {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      throw new Error('The saved workbook is not valid JSON.', { cause: error });
    }

    if (!isWorkbook(parsed)) {
      throw new Error('The saved workbook has an unsupported or invalid structure.');
    }

    return parsed;
  }

  async save(workbook: Workbook): Promise<void> {
    this.storage().setItem(STORAGE_KEY, JSON.stringify(workbook));
    this.channel?.postMessage({ revision: workbook.revision ?? 1, at: Date.now() });
  }

  subscribe(listener: (workbook: Workbook) => void): () => void {
    if (!this.channel) return () => {};
    const handler = (event: MessageEvent) => {
      const saved = this.storage().getItem(STORAGE_KEY);
      if (!saved) return;
      try {
        const workbook = JSON.parse(saved) as Workbook;
        if (isWorkbook(workbook)) listener(workbook);
      } catch {
        // Ignore malformed cross-tab messages; load/save paths report validation errors.
      }
    };
    this.channel.addEventListener('message', handler);
    return () => this.channel?.removeEventListener('message', handler);
  }

  private storage(): Storage {
    const storage = this.document.defaultView?.localStorage;
    if (!storage) {
      throw new Error('Browser storage is not available.');
    }
    return storage;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCell(value: unknown): value is SpreadsheetCell {
  if (!isRecord(value) || typeof value['input'] !== 'string' || !isRecord(value['style'])) {
    return false;
  }
  const style = value['style'];
  const validation = style['validation'];
  return (
    (validation === undefined ||
      (isRecord(validation) &&
        validation['type'] === 'list' &&
        Array.isArray(validation['values']) &&
        validation['values'].every((option) => typeof option === 'string'))) &&
    (style['wrap'] === undefined || typeof style['wrap'] === 'boolean') &&
    (style['border'] === undefined ||
      style['border'] === 'none' ||
      style['border'] === 'all' ||
      style['border'] === 'outer') &&
    (style['borderEdges'] === undefined ||
      (isRecord(style['borderEdges']) &&
        Object.entries(style['borderEdges']).every(
          ([edge, enabled]) =>
            ['top', 'right', 'bottom', 'left'].includes(edge) &&
            typeof enabled === 'boolean',
        ))) &&
    (style['align'] === undefined ||
      style['align'] === 'flex-start' ||
      style['align'] === 'center' ||
      style['align'] === 'flex-end')
  );
}

function isSheet(value: unknown): value is Sheet {
  if (!isRecord(value) || typeof value['id'] !== 'string' || typeof value['name'] !== 'string') {
    return false;
  }
  const cells = value['cells'];
  return (
    isRecord(cells) &&
    Object.values(cells).every(isCell) &&
    optionalIntegerInRange(value['rowCount'], 1, 20_000) &&
    optionalIntegerInRange(value['columnCount'], 1, 100) &&
    optionalIntegerInRange(value['frozenRows'], 0, 20_000) &&
    optionalIntegerInRange(value['frozenColumns'], 0, 100) &&
    (value['filterEnabled'] === undefined || typeof value['filterEnabled'] === 'boolean') &&
    optionalIndexMap(value['columnWidths'], 0, 100, 48, 500) &&
    optionalIndexMap(value['rowHeights'], 0, 20_000, 20, 120) &&
    optionalStringMap(value['filters'], 100)
  );
}

function optionalIntegerInRange(value: unknown, minimum: number, maximum: number): boolean {
  return (
    value === undefined ||
    (typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum)
  );
}

function optionalIndexMap(
  value: unknown,
  minimumIndex: number,
  maximumIndex: number,
  minimumValue: number,
  maximumValue: number,
): boolean {
  return (
    value === undefined ||
    (isRecord(value) &&
      Object.entries(value).every(
        ([index, size]) =>
          /^\d+$/.test(index) &&
          Number(index) >= minimumIndex &&
          Number(index) < maximumIndex &&
          typeof size === 'number' &&
          Number.isInteger(size) &&
          size >= minimumValue &&
          size <= maximumValue,
      ))
  );
}

function optionalStringMap(value: unknown, maximumIndex: number): boolean {
  return (
    value === undefined ||
    (isRecord(value) &&
      Object.entries(value).every(
        ([index, filterValue]) =>
          /^\d+$/.test(index) &&
          Number(index) < maximumIndex &&
          typeof filterValue === 'string',
      ))
  );
}

function isWorkbook(value: unknown): value is Workbook {
  if (
    !isRecord(value) ||
    value['schemaVersion'] !== 1 ||
    typeof value['id'] !== 'string' ||
    typeof value['title'] !== 'string' ||
    typeof value['activeSheetId'] !== 'string' ||
    !Array.isArray(value['sheets']) ||
    !value['sheets'].every(isSheet) ||
    value['sheets'].length === 0 ||
    !Array.isArray(value['activity'])
    || (value['revision'] !== undefined &&
      (typeof value['revision'] !== 'number' || !Number.isInteger(value['revision'])))
  ) {
    return false;
  }

  return true;
}
