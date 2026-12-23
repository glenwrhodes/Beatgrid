import { describe, expect, it } from 'vitest';
import {
  countSteps,
  emptyPattern,
  isStepOn,
  patternFromStrings,
  patternToStrings,
  STEPS,
  toggleStep,
  TRACK_COUNT,
} from './pattern';

describe('pattern', () => {
  it('starts as 6 tracks of 16 empty steps', () => {
    const p = emptyPattern();
    expect(p).toHaveLength(TRACK_COUNT);
    expect(TRACK_COUNT).toBe(6);
    p.forEach((row) => expect(row).toHaveLength(STEPS));
    expect(countSteps(p)).toBe(0);
  });

  it('toggles one step on and back off without touching the original', () => {
    const p0 = emptyPattern();
    const p1 = toggleStep(p0, 2, 5);
    expect(isStepOn(p1, 2, 5)).toBe(true);
    expect(countSteps(p1)).toBe(1);
    expect(isStepOn(p0, 2, 5)).toBe(false);
    expect(countSteps(toggleStep(p1, 2, 5))).toBe(0);
  });

  it('rejects out-of-range steps and tracks', () => {
    const p = emptyPattern();
    expect(() => toggleStep(p, 6, 0)).toThrow(RangeError);
    expect(() => toggleStep(p, 0, 16)).toThrow(RangeError);
    expect(() => toggleStep(p, -1, 0)).toThrow(RangeError);
  });

  it('round-trips through strings', () => {
    const rows = [
      'x... x... x... x...',
      '.... x... .... x...',
      '.... .... .... ....',
      'x.x. x.x. x.x. x.x.',
      '.... .... .... ..x.',
      '.... .... .... .x..',
    ];
    const p = patternFromStrings(rows);
    expect(patternToStrings(p)).toEqual(rows.map((r) => r.replace(/ /g, '')));
    expect(countSteps(p)).toBe(4 + 2 + 8 + 1 + 1);
  });

  it('rejects malformed strings', () => {
    expect(() => patternFromStrings(['x'])).toThrow(RangeError);
    expect(() => patternFromStrings(Array(6).fill('x...'))).toThrow(RangeError);
    expect(() => patternFromStrings(Array(6).fill('o'.repeat(16)))).toThrow(RangeError);
  });
});
