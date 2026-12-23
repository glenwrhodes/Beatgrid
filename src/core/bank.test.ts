import { describe, expect, it } from 'vitest';
import { currentPattern, emptyBank, keyLooks, PATTERN_COUNT, selectPattern, setCurrentPattern, slotOf } from './bank';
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

describe('pattern key looks', () => {
  it('the grid slot is pressed in with a steady LED; nothing else lit when nothing is cued', () => {
    expect(keyLooks(2, null, 5).map((k) => [k.selected, k.cued, k.led])).toEqual([
      [false, false, false],
      [false, false, false],
      [true, false, true],
      [false, false, false],
    ]);
  });

  it('a cued key blinks with the beat: lit on the first half of each beat', () => {
    const led = (step: number) => keyLooks(0, 1, step)[1].led;
    expect(Array.from({ length: 16 }, (_, s) => (led(s) ? 'x' : '.')).join('')).toBe('xx..xx..xx..xx..');
    expect(keyLooks(0, 1, 3)[1].cued).toBe(true);
    expect(keyLooks(0, 1, 3)[0].led).toBe(true); // the playing one stays steady
  });

  it('a cue for the slot already on the grid is not shown as cued', () => {
    expect(keyLooks(1, 1, 2)[1]).toEqual({ selected: true, cued: false, led: true });
  });
});
