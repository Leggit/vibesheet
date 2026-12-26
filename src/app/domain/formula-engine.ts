import type { CellValue } from '../core/models/cell.model';
import type { Sheet } from '../core/models/workbook.model';
import {
  columnLabel,
  parseCellReference,
  sheetColumnCount,
  sheetRowCount,
} from './cell-references';

type FormulaTokenKind = 'number' | 'reference' | 'identifier' | 'operator' | 'error';

interface FormulaToken {
  readonly kind: FormulaTokenKind;
  readonly value: string;
}

const MAX_FORMULA_RANGE_SIZE = 10_000;

export function evaluateCell(
  sheet: Sheet,
  reference: string,
  visiting: ReadonlySet<string> = new Set(),
): CellValue {
  const normalizedReference = reference.toUpperCase();
  const cell = sheet.cells[normalizedReference];
  if (!cell) {
    return '';
  }

  if (!cell.input.startsWith('=')) {
    return cell.input;
  }

  if (visiting.has(normalizedReference)) {
    return '#CYCLE!';
  }

  const nextVisiting = new Set(visiting);
  nextVisiting.add(normalizedReference);

  try {
    const parser = new FormulaParser(cell.input.slice(1), (target) => {
      const coordinate = parseCellReference(target);
      if (
        !coordinate ||
        coordinate.row >= sheetRowCount(sheet) ||
        coordinate.column >= sheetColumnCount(sheet)
      ) {
        throw new Error('#REF!');
      }

      const value = evaluateCell(sheet, target, nextVisiting);
      if (typeof value === 'string' && value.startsWith('#')) {
        throw new Error(value);
      }
      if (typeof value === 'number') {
        return value;
      }
      if (!value.trim()) {
        return null;
      }

      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    });
    const value = parser.parse();
    return Number.isFinite(value) ? value : '#ERROR!';
  } catch (error) {
    if (error instanceof Error && /^#(?:CYCLE|REF|DIV\/0|VALUE)!$/.test(error.message)) {
      return error.message;
    }
    if (error instanceof Error && error.message === '#NAME?') {
      return error.message;
    }
    return '#ERROR!';
  }
}

export function formatCellValue(value: CellValue, format?: string): string {
  if (typeof value === 'string') {
    return value;
  }

  if (format === 'currency') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(value);
  }

  if (format === 'percent') {
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(value);
  }

  return Number.isInteger(value)
    ? String(value)
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

class FormulaParser {
  private position = 0;
  private readonly tokens: readonly FormulaToken[];

  constructor(
    source: string,
    private readonly readCell: (reference: string) => number | null,
  ) {
    this.tokens = tokenize(source);
  }

  parse(): number {
    const result = this.parseExpression();
    if (this.position !== this.tokens.length) {
      throw new Error('Unexpected token');
    }
    return result;
  }

  private parseExpression(): number {
    let value = this.parseTerm();
    while (this.peek('+') || this.peek('-')) {
      const operator = this.take().value;
      const right = this.parseTerm();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  }

  private parseTerm(): number {
    let value = this.parsePrimary();
    while (this.peek('*') || this.peek('/')) {
      const operator = this.take().value;
      const right = this.parsePrimary();
      if (operator === '/' && right === 0) {
        throw new Error('#DIV/0!');
      }
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  }

  private parsePrimary(): number {
    if (this.peek('-')) {
      this.take();
      return -this.parsePrimary();
    }
    if (this.peek('+')) {
      this.take();
      return this.parsePrimary();
    }
    if (this.peek('(')) {
      this.take();
      const value = this.parseExpression();
      this.expect(')');
      return value;
    }

    const token = this.take();
    if (token.kind === 'error') {
      throw new Error(token.value);
    }
    if (token.kind === 'number') {
      return Number(token.value);
    }
    if (token.kind === 'reference') {
      return this.readCell(token.value) ?? 0;
    }
    if (token.kind === 'identifier') {
      return this.parseFunction(token.value);
    }
    throw new Error('Unsupported formula');
  }

  private parseFunction(name: string): number {
    if (!['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'].includes(name)) {
      throw new Error('#NAME?');
    }
    this.expect('(');
    const values: number[] = [];

    if (!this.peek(')')) {
      do {
        if (this.peekReference()) {
          const start = this.take().value;
          const references = this.consume(':') ? this.parseRange(start) : [start];
          for (const reference of references) {
            const value = this.readCell(reference);
            if (value !== null) {
              values.push(value);
            }
          }
        } else {
          values.push(this.parseExpression());
        }
      } while (this.consume(','));
    }

    this.expect(')');
    switch (name) {
      case 'SUM':
        return values.reduce((sum, value) => sum + value, 0);
      case 'AVERAGE':
        if (values.length === 0) {
          throw new Error('#DIV/0!');
        }
        return values.reduce((sum, value) => sum + value, 0) / values.length;
      case 'MIN':
        return values.length ? Math.min(...values) : 0;
      case 'MAX':
        return values.length ? Math.max(...values) : 0;
      case 'COUNT':
        return values.length;
      default:
        throw new Error('#NAME?');
    }
  }

  private parseRange(start: string): readonly string[] {
    const end = this.take();
    if (end.kind !== 'reference') {
      throw new Error('#REF!');
    }

    const first = parseCellReference(start);
    const last = parseCellReference(end.value);
    if (!first || !last) {
      throw new Error('#REF!');
    }

    const minRow = Math.min(first.row, last.row);
    const maxRow = Math.max(first.row, last.row);
    const minColumn = Math.min(first.column, last.column);
    const maxColumn = Math.max(first.column, last.column);
    if ((maxRow - minRow + 1) * (maxColumn - minColumn + 1) > MAX_FORMULA_RANGE_SIZE) {
      throw new Error('Range too large');
    }

    const references: string[] = [];
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let column = minColumn; column <= maxColumn; column += 1) {
        references.push(`${columnLabel(column)}${row + 1}`);
      }
    }
    return references;
  }

  private peek(value: string): boolean {
    return this.tokens[this.position]?.value === value;
  }

  private peekReference(): boolean {
    return this.tokens[this.position]?.kind === 'reference';
  }

  private take(): FormulaToken {
    const token = this.tokens[this.position];
    if (!token) {
      throw new Error('Missing value');
    }
    this.position += 1;
    return token;
  }

  private consume(value: string): boolean {
    if (!this.peek(value)) {
      return false;
    }
    this.take();
    return true;
  }

  private expect(value: string): void {
    if (!this.consume(value)) {
      throw new Error(`Expected ${value}`);
    }
  }
}

function tokenize(source: string): readonly FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let index = 0;

  while (index < source.length) {
    if (/\s/.test(source[index] ?? '')) {
      index += 1;
      continue;
    }

    const match = /^(?:(#REF!)|(\d+(?:\.\d*)?|\.\d+)|([A-Z]+[0-9]+)|([A-Z]+)|([()+\-*\/,:]))/i.exec(
      source.slice(index),
    );
    if (!match) {
      throw new Error('Invalid formula');
    }

    const raw = match[0];
    const error = match[1];
    const number = match[2];
    const reference = match[3];
    const identifier = match[4];
    const operator = match[5];

    if (error) {
      tokens.push({ kind: 'error', value: error });
    } else if (number) {
      tokens.push({ kind: 'number', value: number });
    } else if (reference) {
      const parsedReference = parseCellReference(reference);
      if (!parsedReference) {
        throw new Error('#REF!');
      }
      tokens.push({ kind: 'reference', value: reference.toUpperCase() });
    } else if (identifier) {
      tokens.push({ kind: 'identifier', value: identifier.toUpperCase() });
    } else if (operator) {
      tokens.push({ kind: 'operator', value: operator });
    } else {
      throw new Error('Invalid formula');
    }

    index += raw.length;
  }

  return tokens;
}
