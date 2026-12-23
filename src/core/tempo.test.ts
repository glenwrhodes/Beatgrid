import { describe, expect, it } from 'vitest';
import { displayText, SEG, segmentsFor } from '../ui/sevenSegment';
import { clampBpm, dragTempo, KNOB_SWEEP, knobAngle, MAX_BPM, MIN_BPM } from './tempo';

describe('tempo', () => {
  it('clamps to 60–200 whole BPM', () => {
    expect(clampBpm(119.6)).toBe(120);
    expect(clampBpm(10)).toBe(MIN_BPM);
    expect(clampBpm(999)).toBe(MAX_BPM);
    expect(clampBpm(NaN)).toBe(120);
  });

  it('drags up to speed up, down to slow down', () => {
    expect(dragTempo(120, -20)).toBe(130); // 20 px up
    expect(dragTempo(120, 20)).toBe(110);
    expect(dragTempo(120, -20, true)).toBe(123); // fine: 8 px per BPM, rounded
    expect(dragTempo(120, -10_000)).toBe(MAX_BPM);
  });

  it('maps the range onto the knob sweep', () => {
    expect(knobAngle(MIN_BPM, MIN_BPM, MAX_BPM)).toBeCloseTo(-KNOB_SWEEP);
    expect(knobAngle(130, MIN_BPM, MAX_BPM)).toBeCloseTo(0);
    expect(knobAngle(MAX_BPM, MIN_BPM, MAX_BPM)).toBeCloseTo(KNOB_SWEEP);
  });
});

describe('seven-segment display', () => {
  it('lights the right segments', () => {
    expect(segmentsFor('8')).toBe(127);
    expect(segmentsFor('1')).toBe(SEG.b | SEG.c);
    expect(segmentsFor('7')).toBe(SEG.a | SEG.b | SEG.c);
    expect(segmentsFor('0') & SEG.g).toBe(0);
    expect(segmentsFor(' ')).toBe(0);
    expect(() => segmentsFor('x')).toThrow(RangeError);
  });

  it('right-aligns without leading zeros', () => {
    expect(displayText(120)).toBe('120');
    expect(displayText(85)).toBe(' 85');
    expect(displayText(200)).toBe('200');
  });
});
