import { describe, expect, it } from 'vitest';
import { currentPattern, emptyBank, PATTERN_COUNT, selectPattern, setCurrentPattern, slotOf } from './bank';
import { countSteps, patternToStrings, toggleStep } from './pattern';

describe('pattern bank', () => {
  it('starts with four empty patterns and A selected', () => {
    const b = emptyBank();
    expect(PATTERN_COUNT).toBe(4);
    expect(b.patterns).toHaveLength(4);
    expect(b.selected).toBe(0);
    b.patterns.forEach((p) => expect(countSteps(p)).toBe(0));
  });

  it('keeps each slot separate: a beat in A, B empty, A still there after switching back', () => {
    let b = emptyBank();
    b = setCurrentPattern(b, toggleStep(currentPattern(b), 0, 0));
    b = setCurrentPattern(b, toggleStep(currentPattern(b), 1, 4));
    const a = patternToStrings(currentPattern(b));
    b = selectPattern(b, 1);
    expect(countSteps(currentPattern(b))).toBe(0);
    b = setCurrentPattern(b, toggleStep(currentPattern(b), 5, 15));
    b = selectPattern(b, 0);
    expect(patternToStrings(currentPattern(b))).toEqual(a);
    expect(countSteps(b.patterns[1])).toBe(1);
  });

  it('does not change the bank it was given', () => {
    const b0 = emptyBank();
    const b1 = setCurrentPattern(b0, toggleStep(currentPattern(b0), 2, 2));
    const b2 = selectPattern(b1, 3);
    expect(countSteps(currentPattern(b0))).toBe(0);
    expect(b1.selected).toBe(0);
    expect(b2.selected).toBe(3);
  });

  it('rejects slots outside A to D and maps names to slots', () => {
    expect(() => selectPattern(emptyBank(), 4)).toThrow(RangeError);
    expect(() => selectPattern(emptyBank(), -1)).toThrow(RangeError);
    expect(() => selectPattern(emptyBank(), 1.5)).toThrow(RangeError);
    expect([slotOf('A'), slotOf('b'), slotOf('D'), slotOf('E')]).toEqual([0, 1, 3, -1]);
  });
});
