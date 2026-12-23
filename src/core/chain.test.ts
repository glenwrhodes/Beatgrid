import { describe, expect, it } from 'vitest';
import { appendToChain, chainCells, chainToString, MAX_CHAIN, removeLast, slotForBar, type Chain } from './chain';

const build = (...slots: number[]): Chain => slots.reduce<Chain>((c, s) => appendToChain(c, s), []);

describe('chain', () => {
  it('builds up one letter at a time: A A B C', () => {
    let c: Chain = [];
    const seen: string[] = [];
    for (const s of [0, 0, 1, 2]) {
      c = appendToChain(c, s);
      seen.push(chainToString(c));
    }
    expect(seen).toEqual(['A', 'AA', 'AAB', 'AABC']);
  });

  it('does not change the chain it was given', () => {
    const c = build(0, 1);
    appendToChain(c, 3);
    removeLast(c);
    expect(chainToString(c)).toBe('AB');
  });

  it('stops at 16 entries', () => {
    let c: Chain = [];
    for (let i = 0; i < 20; i++) c = appendToChain(c, i % 4);
    expect(c).toHaveLength(MAX_CHAIN);
    expect(chainToString(c)).toBe('ABCD'.repeat(4));
  });

  it('removes the last entry; empty stays empty', () => {
    expect(chainToString(removeLast(build(0, 2, 3)))).toBe('AC');
    expect(removeLast([])).toEqual([]);
  });

  it('rejects slots outside A–D', () => {
    expect(() => appendToChain([], 4)).toThrow(RangeError);
    expect(() => appendToChain([], -1)).toThrow(RangeError);
  });

  it('says which pattern plays in each bar, looping', () => {
    const c = build(0, 0, 1, 2);
    expect(Array.from({ length: 9 }, (_, b) => slotForBar(c, b))).toEqual([0, 0, 1, 2, 0, 0, 1, 2, 0]);
    expect(slotForBar([], 3)).toBeNull();
  });

  it('shows 16 cells, with the cursor on the first free one only while writing', () => {
    const cells = chainCells(build(0, 1), true);
    expect(cells).toHaveLength(16);
    expect(cells.slice(0, 3)).toEqual([
      { slot: 0, cursor: false },
      { slot: 1, cursor: false },
      { slot: null, cursor: true },
    ]);
    expect(chainCells(build(0, 1), false).some((c) => c.cursor)).toBe(false);
    const full = build(...Array(16).fill(3));
    expect(chainCells(full, true).some((c) => c.cursor)).toBe(false);
  });
});
