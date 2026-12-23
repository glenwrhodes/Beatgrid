import { emptyPattern, type Pattern } from './pattern';

/** The pattern slots, in button order. */
export const PATTERN_NAMES = ['A', 'B', 'C', 'D'] as const;
export const PATTERN_COUNT = PATTERN_NAMES.length;

/** Four patterns and the one on the grid. Treated as immutable: every change returns a new bank. */
export interface Bank {
  readonly patterns: readonly Pattern[];
  /** Index of the pattern shown on the grid (0 = A). */
  readonly selected: number;
}

function checkSlot(i: number): void {
  if (!Number.isInteger(i) || i < 0 || i >= PATTERN_COUNT) throw new RangeError(`pattern slot out of range: ${i}`);
}

export function emptyBank(): Bank {
  return { patterns: Array.from({ length: PATTERN_COUNT }, emptyPattern), selected: 0 };
}

/** The pattern on the grid. */
export function currentPattern(b: Bank): Pattern {
  return b.patterns[b.selected];
}

/** Show another slot on the grid. Nothing in any pattern changes. */
export function selectPattern(b: Bank, i: number): Bank {
  checkSlot(i);
  return i === b.selected ? b : { ...b, selected: i };
}

/** Replace the pattern on the grid; the other slots are untouched. */
export function setCurrentPattern(b: Bank, p: Pattern): Bank {
  return { ...b, patterns: b.patterns.map((old, i) => (i === b.selected ? p : old)) };
}

/** Slot index for a name ('A'..'D', any case), or -1. */
export function slotOf(name: string): number {
  return PATTERN_NAMES.indexOf(name.toUpperCase() as (typeof PATTERN_NAMES)[number]);
}
