import { describe, expect, it } from 'vitest';
import { displayText, SEG, SEGMENT_LETTER, segmentsFor } from '../ui/sevenSegment';
import { clampBpm, clampKnob, dragKnobValue, dragTempo, KNOB_SWEEP, knobAngle, MAX_BPM, MIN_BPM, SWING_KNOB } from './tempo';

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

  it('swing knob: 50–75%, 4 px per percent, up is more swing', () => {
    expect(clampKnob(SWING_KNOB, 49)).toBe(50);
    expect(clampKnob(SWING_KNOB, 80)).toBe(75);
    expect(dragKnobValue(SWING_KNOB, 50, -40)).toBe(60);
    expect(dragKnobValue(SWING_KNOB, 50, -100)).toBe(75); // full travel is 100 px
    expect(dragKnobValue(SWING_KNOB, 60, -24, true)).toBe(62);
    expect(SWING_KNOB.default).toBe(50); // straight until turned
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

  it('draws the pattern letters A b C d, each different from every digit, and a cursor', () => {
    expect(segmentsFor('A')).toBe(SEG.a | SEG.b | SEG.c | SEG.e | SEG.f | SEG.g);
    expect(segmentsFor('C')).toBe(SEG.a | SEG.d | SEG.e | SEG.f);
    const digits = [...'0123456789'].map(segmentsFor);
    for (const l of [...'AbCd']) expect(digits).not.toContain(segmentsFor(l));
    expect(segmentsFor('_')).toBe(SEG.d);
    expect([...'ABCD'].map((l) => SEGMENT_LETTER[l]).join('')).toBe('AbCd');
  });

  it('right-aligns without leading zeros', () => {
    expect(displayText(120)).toBe('120');
    expect(displayText(85)).toBe(' 85');
    expect(displayText(200)).toBe('200');
  });
});
