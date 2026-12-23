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

/** How a pattern key looks in one frame. */
export interface KeyLook {
  /** Pushed in with its LED steady: the pattern on the grid. */
  selected: boolean;
  /** Waiting for the bar line: its LED blinks. */
  cued: boolean;
  /** Is the LED lit in this frame. */
  led: boolean;
}

/**
 * The four keys. A cued key blinks with the beat: lit for the first half of
 * each beat (steps 1–2, 5–6, ...), dark for the second, so it flashes in time
 * and goes steady the moment its bar starts. `playhead` -1 (no step yet) counts as lit.
 */
export function keyLooks(gridSlot: number, cuedSlot: number | null, playhead: number): KeyLook[] {
  const blinkOn = playhead < 0 || playhead % 4 < 2;
  return PATTERN_NAMES.map((_, i) => {
    const selected = i === gridSlot;
    const cued = i === cuedSlot && !selected;
    return { selected, cued, led: selected || (cued && blinkOn) };
  });
}

/** Replace one slot's pattern, whichever is selected. */
export function setPatternAt(b: Bank, slot: number, p: Pattern): Bank {
  checkSlot(slot);
  return { ...b, patterns: b.patterns.map((old, i) => (i === slot ? p : old)) };
}

/**
 * Copy one slot's pattern into another. Patterns are never changed in place
 * (every edit makes a new one), so the two slots can be edited separately
 * from here on. Copying a slot onto itself changes nothing.
 */
export function copyPattern(b: Bank, from: number, to: number): Bank {
  checkSlot(from);
  checkSlot(to);
  return from === to ? b : setPatternAt(b, to, b.patterns[from]);
}
