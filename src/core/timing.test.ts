import { describe, expect, it } from 'vitest';
import { flashLevels, playheadAt } from './playhead';
import { StepSequencer, stepDuration, swingDelay } from './timing';

describe('stepDuration', () => {
  it('is a 16th note', () => {
    expect(stepDuration(120)).toBeCloseTo(0.125);
    expect(stepDuration(60)).toBeCloseTo(0.25);
  });
});

describe('swingDelay', () => {
  it('leaves the first 16th of each pair on the grid', () => {
    for (const s of [0, 2, 4, 14]) expect(swingDelay(s, 120, 75)).toBe(0);
  });

  it('delays the second 16th from nothing (50%) to half a step (75%)', () => {
    expect(swingDelay(1, 120, 50)).toBe(0);
    expect(swingDelay(1, 120, 75)).toBeCloseTo(0.0625);
    expect(swingDelay(3, 120, 66)).toBeCloseTo(0.32 * 0.125);
    expect(swingDelay(15, 60, 75)).toBeCloseTo(0.125); // scales with tempo
  });

  it('splits each pair S : 100−S', () => {
    const d = stepDuration(100);
    const first = d + swingDelay(1, 100, 60); // step 1 → step 2
    const second = d - swingDelay(1, 100, 60); // step 2 → step 3
    expect(first / (first + second)).toBeCloseTo(0.6);
  });

  it('keeps out-of-range swing inside 50–75%', () => {
    expect(swingDelay(1, 120, 10)).toBe(0);
    expect(swingDelay(1, 120, 99)).toBeCloseTo(swingDelay(1, 120, 75));
  });
});

describe('StepSequencer', () => {
  it('swings every second step and keeps the grid underneath', () => {
    const seq = new StepSequencer();
    seq.start(0);
    const ev = seq.advance(0, 1.01, 120, 75);
    expect(ev.map((e) => e.step)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ev.map((e) => +e.time.toFixed(4))).toEqual([0, 0.1875, 0.25, 0.4375, 0.5, 0.6875, 0.75, 0.9375, 1]);
  });

  it('holds a swung step back until its own (later) time is inside the window', () => {
    const seq = new StepSequencer();
    seq.start(0);
    expect(seq.advance(0, 0.15, 120, 75).map((e) => e.step)).toEqual([0]); // step 2 is at 0.1875, not 0.125
    expect(seq.advance(0.1, 0.2, 120, 75)).toEqual([{ step: 1, time: 0.1875 }]);
  });

  it('returns each step once, in order, inside the lookahead window', () => {
    const seq = new StepSequencer();
    seq.start(1);
    const a = seq.advance(1, 1.3, 120);
    expect(a.map((e) => e.step)).toEqual([0, 1, 2]);
    expect(a.map((e) => e.time)).toEqual([1, 1.125, 1.25]);
    expect(seq.advance(1.05, 1.3, 120)).toEqual([]); // nothing new yet
    expect(seq.advance(1.1, 1.4, 120).map((e) => e.step)).toEqual([3]);
  });

  it('wraps from step 16 back to step 1', () => {
    const seq = new StepSequencer();
    seq.start(0);
    const steps: number[] = [];
    for (let t = 0; t < 2.2; t += 0.025) steps.push(...seq.advance(t, t + 0.1, 120).map((e) => e.step));
    expect(steps.slice(0, 18)).toEqual([...Array(16).keys(), 0, 1]);
  });

  it('skips whole steps it missed instead of bursting them out', () => {
    const seq = new StepSequencer();
    seq.start(0);
    seq.advance(0, 0.1, 120); // step 0
    const late = seq.advance(1.01, 1.11, 120); // clock jumped a second
    expect(late[0]).toEqual({ step: 8, time: 1 });
    expect(late.map((e) => e.step)).toEqual([8]);
    expect(seq.skipped).toBe(7); // steps 2–8 never went out, and are counted
  });

  it('times the next step from the tempo in force when it is scheduled', () => {
    const seq = new StepSequencer();
    seq.start(0);
    expect(seq.advance(0, 0.1, 120)).toEqual([{ step: 0, time: 0 }]);
    // Tempo raised to 200 before step 2 is scheduled: it comes 75 ms after step 1, not 125.
    expect(seq.advance(0.05, 0.15, 200)).toEqual([{ step: 1, time: 0.075 }]);
    expect(seq.advance(0.1, 0.2, 200)).toEqual([{ step: 2, time: 0.15 }]);
  });

  it('returns nothing when stopped', () => {
    const seq = new StepSequencer();
    expect(seq.advance(0, 1, 120)).toEqual([]);
    seq.start(0);
    seq.stop();
    expect(seq.advance(0, 1, 120)).toEqual([]);
  });
});

describe('playhead', () => {
  const fired = [
    { step: 0, time: 1, tracks: [0] },
    { step: 1, time: 1.125, tracks: [] },
    { step: 2, time: 1.25, tracks: [0, 3] },
  ];

  it('shows the latest step that has started', () => {
    expect(playheadAt(fired, 0.5)).toBe(-1);
    expect(playheadAt(fired, 1)).toBe(0);
    expect(playheadAt(fired, 1.2)).toBe(1);
    expect(playheadAt(fired, 1.3)).toBe(2);
  });

  it('flashes the pads that played, fading out', () => {
    const at = flashLevels(fired, 1.25);
    expect(at[0 * 16 + 2]).toBeCloseTo(1);
    expect(at[3 * 16 + 2]).toBeCloseTo(1);
    expect(at[0 * 16 + 0]).toBe(0); // step 1's flash has faded
    const later = flashLevels(fired, 1.25 + 0.09);
    expect(later[2]).toBeCloseTo(0.5);
    expect(flashLevels(fired, 2)[2]).toBe(0);
  });
});
