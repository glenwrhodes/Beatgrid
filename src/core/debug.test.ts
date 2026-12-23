import { describe, expect, it } from 'vitest';
import { cursorPosition, measuredOffsets, predictedOffsets, waveformColumns } from './debug';
import { StepSequencer } from './timing';

describe('timing offsets', () => {
  it('predicts nothing at 50% and half a step on the off-beats at 75%', () => {
    expect(predictedOffsets(120, 50).every((o) => o === 0)).toBe(true);
    const p = predictedOffsets(120, 75);
    expect(p[0]).toBe(0);
    expect(p[1]).toBeCloseTo(0.0625);
    expect(p[14]).toBe(0);
    expect(p[15]).toBeCloseTo(0.0625);
  });

  it('measures the same offsets from real scheduled times', () => {
    const seq = new StepSequencer();
    seq.start(3);
    const fired = seq.advance(3, 5.5, 100, 66); // over a bar at 100 BPM, 66% swing
    const m = measuredOffsets(fired, 100);
    const p = predictedOffsets(100, 66);
    m.forEach((v, s) => expect(v).toBeCloseTo(p[s], 9));
  });

  it('leaves steps without enough history empty, and skips over gaps', () => {
    expect(measuredOffsets([{ step: 0, time: 0 }], 120).every((v) => v === null)).toBe(true);
    const m = measuredOffsets(
      [
        { step: 4, time: 0.5 },
        { step: 5, time: 0.66 }, // 35 ms late
        { step: 8, time: 1.0 }, // after a gap: no anchor
      ],
      120,
    );
    expect(m[5]).toBeCloseTo(0.035);
    expect(m[8]).toBeNull();
  });
});

describe('cursorPosition', () => {
  const fired = [
    { step: 4, time: 10.5 },
    { step: 5, time: 10.6875 }, // swung 75% at 120 BPM: grid 10.625 + 62.5 ms
  ];

  it('runs along the straight grid between steps', () => {
    expect(cursorPosition(fired, 10.5, 120, 75)).toBeCloseTo(4);
    expect(cursorPosition(fired, 10.5625, 120, 75)).toBeCloseTo(4.5);
    // Just after the swung step 6 sounds, the cursor is 1.5 steps past step 5.
    expect(cursorPosition(fired, 10.6875, 120, 75)).toBeCloseTo(5.5);
  });

  it('is null before anything has played, and wraps at the bar line', () => {
    expect(cursorPosition(fired, 10, 120, 75)).toBeNull();
    expect(cursorPosition([{ step: 15, time: 1 }], 1.25, 120, 50)).toBeCloseTo(1);
  });
});

describe('waveformColumns', () => {
  it('keeps the peaks of each slice', () => {
    const s = new Float32Array([0, 0.5, -0.25, 0, 0.1, -0.9, 0, 0]);
    const { min, max } = waveformColumns(s, 4);
    expect([...max].map((v) => +v.toFixed(2))).toEqual([0.5, 0, 0.1, 0]);
    expect([...min].map((v) => +v.toFixed(2))).toEqual([0, -0.25, -0.9, 0]);
  });

  it('copes with more columns than samples', () => {
    const { max } = waveformColumns(new Float32Array([1, -1]), 4);
    expect(max).toHaveLength(4);
  });
});
