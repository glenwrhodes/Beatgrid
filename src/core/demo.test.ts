import { describe, expect, it } from 'vitest';
import { chainToString } from './chain';
import { DEMO, demoBank } from './demo';
import { countSteps, patternToStrings } from './pattern';
import { clampBpm } from './tempo';
import { MAX_SWING, MIN_SWING } from './timing';

describe('demo', () => {
  it('is a four-bar chain A A B C', () => {
    expect(chainToString(DEMO.chain)).toBe('AABC');
  });

  it('has a different beat in A, B and C, and leaves D empty', () => {
    const [a, b, c, d] = DEMO.patterns.map(patternToStrings);
    expect(new Set([a, b, c].map((p) => p.join('|'))).size).toBe(3);
    DEMO.patterns.slice(0, 3).forEach((p) => expect(countSteps(p)).toBeGreaterThan(8));
    expect(countSteps(DEMO.patterns[3])).toBe(0);
    expect(d.every((row) => row === '................')).toBe(true);
  });

  it('every pattern has a kick on the one, so each bar is clearly marked', () => {
    DEMO.patterns.slice(0, 3).forEach((p) => expect(p[0][0]).toBe(true));
  });

  it("B ends on an open hat that the next bar's closed hat chokes", () => {
    expect(DEMO.patterns[1][4][14]).toBe(true); // open hat on 15
    expect(DEMO.patterns[2][3][0]).toBe(true); // C starts with a closed hat
  });

  it("uses a tempo and swing inside the knobs' ranges, with A on the grid", () => {
    expect(clampBpm(DEMO.bpm)).toBe(DEMO.bpm);
    expect(DEMO.swing).toBeGreaterThanOrEqual(MIN_SWING);
    expect(DEMO.swing).toBeLessThanOrEqual(MAX_SWING);
    expect(demoBank().selected).toBe(0);
  });
});
