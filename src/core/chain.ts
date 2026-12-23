import { PATTERN_COUNT, PATTERN_NAMES } from './bank';

/** Longest chain: one cell per step column in the chain window. */
export const MAX_CHAIN = 16;

/** Pattern slots (0 = A) in play order. Treated as immutable. */
export type Chain = readonly number[];

/** Add a slot at the end. A full chain is returned unchanged. */
export function appendToChain(c: Chain, slot: number): Chain {
  if (!Number.isInteger(slot) || slot < 0 || slot >= PATTERN_COUNT) throw new RangeError(`pattern slot out of range: ${slot}`);
  return c.length >= MAX_CHAIN ? c : [...c, slot];
}

/** Drop the last entry (an empty chain stays empty). */
export function removeLast(c: Chain): Chain {
  return c.slice(0, -1);
}

/** The chain as letters, e.g. "AABC". */
export function chainToString(c: Chain): string {
  return c.map((s) => PATTERN_NAMES[s]).join('');
}

/** Slot that plays in bar `bar` (0 = first bar after Play): the chain loops. Null for an empty chain. */
export function slotForBar(c: Chain, bar: number): number | null {
  if (c.length === 0) return null;
  return c[((bar % c.length) + c.length) % c.length];
}

/** What one cell of the chain window shows. */
export interface ChainCell {
  /** Pattern slot in this cell, or null. */
  slot: number | null;
  /** Write mode: the cell the next letter goes into. */
  cursor: boolean;
}

/** The 16 cells of the chain window. In write mode the first free cell shows the cursor (none when full). */
export function chainCells(c: Chain, writing: boolean): ChainCell[] {
  return Array.from({ length: MAX_CHAIN }, (_, i) => ({
    slot: i < c.length ? c[i] : null,
    cursor: writing && i === c.length,
  }));
}
